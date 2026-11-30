import type { Dispatch, RefObject, SetStateAction } from "react";
import { trNow } from "../../model/localeNow";
import type { SubmitOptions } from "../../model/submission";
import type { ControlOutcome } from "../../../features/orchestration/model/orchestration";
import type { OrchestrationProposal } from "../../../features/orchestration/model/orchestrationPlan";
import {
  completeOrchestrationProposal,
  withOrchestrationProposal,
} from "../../../features/orchestration/model/orchestrationPlan";
import type {
  Block,
  Session,
  TurnIntent,
} from "../../../features/sessions/model/session";
import type {
  EditedResendAttempt,
  EditedResendCoordinator,
} from "../../../features/sessions/model/editLastTurn";
import {
  finishSessionTurn,
  flushSessionCheckpoint,
  notifyReviewChanged,
} from "../../../features/sessions/model/checkpoint";
import {
  applyHarnessEvent,
  promoteLastAssistantToPlan,
  stopHarnessSession,
  stopStreaming,
} from "../../../integrations/harness";
import { isProviderFailureText } from "../../../features/sessions/model/plan";
import {
  lastAssistantTextInTurn,
  turnNeedsNoResponseNotice,
  withPlanStatus,
} from "../../model/submissionFacts";
import { detachSessionWorktree, worktreeDeletedExternally } from "../../../features/source-control/model/worktrees";
import { announceSessionFinished } from "../../../features/notifications/data/notifications";
import { isHabitRun } from "../../../features/monos/model/monoHabits";
import { nudgeWatchedFiles } from "../../../features/files/model/fileWatch";
import { notifyGitChanged } from "../../../platform/tauri/fs";
import type { TurnEventState } from "./events";

type TurnGenRef = RefObject<Map<string, number>>;

function isCurrentTurn(
  turnGen: TurnGenRef,
  sessionId: string,
  gen: number,
): boolean {
  return turnGen.current.get(sessionId) === gen;
}

export type FinalizeTurnInput = {
  sessionId: string;
  gen: number;
  turnGen: TurnGenRef;
  sessionsRef: RefObject<Session[]>;
  setSessions: Dispatch<SetStateAction<Session[]>>;
  activeSessionIdRef: RefObject<string | undefined>;
  switchingWorktrees: RefObject<Map<string, string>>;
  current: Session;
  workCwd: string;
  checkpointTurnId: string | undefined;
  buildSucceeded: boolean;
  completedProposal: OrchestrationProposal | undefined;
  proposalDraft: OrchestrationProposal | undefined;
  proposalId: string | undefined;
  intent: TurnIntent;
  approvedPlan: Block | undefined;
  rawCommand: boolean;
  planEventKey: string;
  state: TurnEventState;
  flushHarnessEvents: () => void;
  nudgeWorkspace: (cwd?: string) => void;
};

/**
 * Stop a failed provider, record the checkpoint and settle the transcript in
 * one place. The returned outcome is what `onSettled` reports, unless a newer
 * turn has superseded this one.
 */
export async function finalizeTurn(
  input: FinalizeTurnInput,
): Promise<ControlOutcome> {
  const { state } = input;
  if (
    state.providerFailureSeen &&
    isCurrentTurn(input.turnGen, input.sessionId, input.gen)
  ) {
    await stopHarnessSession(input.current.harness, input.sessionId).catch(
      () => undefined,
    );
  }
  if (input.checkpointTurnId) {
    await finishSessionTurn(input.sessionId, input.workCwd, {
      turnId: input.checkpointTurnId,
    });
  }
  if (!isCurrentTurn(input.turnGen, input.sessionId, input.gen)) {
    return state.controlOutcome;
  }

  input.flushHarnessEvents();
  const outcome: ControlOutcome = {
    status:
      state.providerFailureSeen ||
      isProviderFailureText(state.controlText) ||
      !input.buildSucceeded
        ? "failed"
        : "completed",
    text: state.controlText.trim(),
    ...(state.providerFailureSeen ? { error: state.controlOutcome.error } : {}),
  };
  state.controlOutcome = outcome;
  await flushSessionCheckpoint(input.sessionId);
  input.setSessions((prev) =>
    prev.map((session) => {
      if (session.id !== input.sessionId) return session;
      const stopped = stopStreaming(session);
      const providerFailed =
        state.providerFailureSeen ||
        isProviderFailureText(lastAssistantTextInTurn(stopped));
      const finalized =
        input.proposalDraft && input.proposalId
          ? withOrchestrationProposal(
              stopped,
              input.proposalId,
              input.completedProposal &&
                !providerFailed &&
                input.buildSucceeded
                ? input.completedProposal
                : completeOrchestrationProposal(
                    input.proposalDraft,
                    state.nativeProposalText || state.proposalText,
                    providerFailed || !input.buildSucceeded
                      ? (outcome.error ??
                          trNow("app.gate.proposal.planning_failed"))
                      : undefined,
                  ),
            )
          : input.intent === "plan" &&
              !state.nativePlanSeen &&
              !providerFailed
            ? promoteLastAssistantToPlan(stopped, input.planEventKey)
            : stopped;
      const withStatus =
        input.approvedPlan && input.intent === "build"
          ? withPlanStatus(
              finalized,
              input.approvedPlan.id,
              input.buildSucceeded && !providerFailed ? "built" : "ready",
            )
          : finalized;
      // A completed turn with no assistant prose would otherwise leave only
      // the timer and empty space; say what happened. Plans and native
      // commands are answers without prose.
      if (
        input.intent === "plan" ||
        input.intent === "orchestrate" ||
        input.rawCommand ||
        !turnNeedsNoResponseNotice(withStatus, providerFailed)
      ) {
        return withStatus;
      }
      return applyHarnessEvent(withStatus, {
        type: "status",
        text: trNow("app.session.no_response"),
      });
    }),
  );
  // A worktree removed outside the app fails every turn. Detach the session
  // as an in-app removal would, so it can pick a new checkout.
  const worktreePath = input.current.worktreeCwd;
  if (state.providerFailureSeen && worktreePath) {
    void worktreeDeletedExternally(worktreePath)
      .then((deleted) => {
        if (
          !deleted ||
          input.switchingWorktrees.current.has(input.sessionId)
        )
          return;
        // Through the ref too, or a pending event flush puts it back.
        input.sessionsRef.current = input.sessionsRef.current.map((session) =>
          session.id === input.sessionId &&
          !session.busy &&
          !session.worktreeRemoved &&
          session.worktreeCwd === worktreePath
            ? detachSessionWorktree(session, session.cwd, worktreePath)
            : session,
        );
        input.setSessions(input.sessionsRef.current);
      })
      .catch(() => undefined);
  }
  // Next tick: the flush above has rendered by then, so the banner quotes the
  // reply's final text rather than the previous batch.
  window.setTimeout(() => {
    const finished = input.sessionsRef.current.find(
      (session) => session.id === input.sessionId,
    );
    const visible = input.sessionId === input.activeSessionIdRef.current;
    // A habit's hidden run speaks through its Mono's chat instead.
    if (finished && !isHabitRun(input.sessionId))
      void announceSessionFinished(finished, visible);
  }, 0);
  notifyReviewChanged(input.sessionId);
  notifyGitChanged();
  input.nudgeWorkspace(input.workCwd);
  nudgeWatchedFiles();
  window.setTimeout(() => nudgeWatchedFiles(), 150);
  return outcome;
}

/** Unexpected failure outside the turn body: report it and stop the UI. */
export function reportTurnCrash(input: {
  sessionId: string;
  gen: number;
  turnGen: TurnGenRef;
  setSessions: Dispatch<SetStateAction<Session[]>>;
  enqueueHarnessEvent: (
    sessionId: string,
    event: { type: "session.error"; message: string },
  ) => void;
  flushHarnessEvents: () => void;
  state: TurnEventState;
  proposalId: string | undefined;
  proposalDraft: OrchestrationProposal | undefined;
  error: unknown;
}): void {
  const message =
    input.error instanceof Error ? input.error.message : String(input.error);
  input.state.controlOutcome = {
    status: "failed",
    text: input.state.controlText,
    error: message,
  };
  if (!isCurrentTurn(input.turnGen, input.sessionId, input.gen)) return;
  input.enqueueHarnessEvent(input.sessionId, {
    type: "session.error",
    message,
  });
  input.flushHarnessEvents();
  input.setSessions((prev) =>
    prev.map((session) => {
      if (session.id !== input.sessionId) return session;
      const stopped = {
        ...stopStreaming(session),
        worktreePreparing: undefined,
      };
      return input.proposalId && input.proposalDraft
        ? withOrchestrationProposal(
            stopped,
            input.proposalId,
            completeOrchestrationProposal(
              input.proposalDraft,
              "",
              input.state.controlOutcome.error,
            ),
          )
        : stopped;
    }),
  );
}

/** Release the edited-resend lane and report the settled outcome once. */
export function settleTurn(input: {
  sessionId: string;
  gen: number;
  turnGen: TurnGenRef;
  editedResend: EditedResendAttempt | undefined;
  editedResends: EditedResendCoordinator;
  state: TurnEventState;
  onSettled: SubmitOptions["onSettled"];
}): void {
  input.editedResend?.reject();
  if (input.editedResend) input.editedResends.finish(input.sessionId);
  input.onSettled?.(
    input.turnGen.current.get(input.sessionId) !== input.gen
      ? { status: "cancelled", text: input.state.controlText }
      : input.state.controlOutcome,
  );
}
