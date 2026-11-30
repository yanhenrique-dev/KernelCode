import type { RefObject } from "react";
import { trNow } from "../../model/localeNow";
import type { Submit, SubmitOptions } from "../../model/submission";
import type { SubmissionAcceptance } from "../../model/submissionAcceptance";
import { submitAfterProjectSync } from "../../model/submissionAcceptance";
import { remoteProjectFor } from "../../../features/connections/model/remoteProjects";
import { remoteSessionActions } from "../../../features/connections/model/remoteSessionActions";
import { looksLikeProject } from "../../../features/projects/model/recents";
import type { ProjectLocationSync } from "../../../features/projects/data/projectLocation";
import { synchronizeProjectLocation } from "../../../features/projects/data/projectLocation";
import { createEditedResendAttempt } from "../../../features/sessions/model/editLastTurn";
import type { EditedResendCoordinator } from "../../../features/sessions/model/editLastTurn";
import { isPreparingHandoff } from "../../../features/sessions/model/handoff";
import { queuedMessageForSubmit } from "../../../features/sessions/model/messageQueue";
import {
  sessionWorkCwd,
  type Attachment,
  type Session,
} from "../../../features/sessions/model/session";
import { orchestrator } from "../../../features/orchestration/model/orchestration";
import { isEqualOrInside, pathKey } from "../../../shared/lib/paths";
import { forgetHarnessSession } from "../../../integrations/harness";
import { withPlanBuildTarget } from "../../model/submissionFacts";
import { trackAppRequest, validateManagedTarget } from "./managed";
import type { SubmissionCandidate } from "./types";
import type { HarnessEventQueue } from "../../model/harnessFlush";

export type GateResult =
  | { kind: "remote"; acceptance: SubmissionAcceptance }
  | { kind: "reject" }
  | { kind: "managed-unavailable" }
  | { kind: "status"; text: string }
  | { kind: "accepted"; candidate: SubmissionCandidate };

export type SubmissionGateInput = {
  sessionId: string;
  text: string;
  attachments: Attachment[];
  options: SubmitOptions | undefined;
  sessionsRef: RefObject<Session[]>;
  removingSessionIds: ReadonlySet<string>;
  removingWorktreePaths: ReadonlySet<string>;
  switchingWorktrees: ReadonlyMap<string, string>;
  isSwitchingNavigation: (sessionId: string) => boolean;
  editedResends: Pick<EditedResendCoordinator, "isActive">;
  flushEvents: () => void;
};

/**
 * Decide whether a submission may proceed, before any local queue or
 * provider state is touched. Rejections with a user-visible reason are
 * returned as `status`; the caller emits them in the same order as before.
 */
export function gateSubmission(input: SubmissionGateInput): GateResult {
  const { sessionId, text, attachments, options, sessionsRef } = input;
  const remote = sessionsRef.current.find(
    (session) => session.id === sessionId,
  );
  if (remote && remoteProjectFor(remote.cwd)) {
    return {
      kind: "remote",
      acceptance: !!remoteSessionActions(sessionId)?.submit(
        text,
        attachments,
        options,
      ),
    };
  }
  if (input.editedResends.isActive(sessionId)) return { kind: "reject" };
  // Output already received belongs before the submitted user message.
  // Flush before reading the session too, since pending errors can settle it.
  input.flushEvents();
  const controlError = orchestrator.submissionError(
    sessionId,
    options?.managed,
  );
  if (controlError) return { kind: "status", text: controlError };
  // Look up the managed target once; the checks below and `storedCurrent`
  // both need the same snapshot and nothing between them mutates the list.
  const managedTarget = options?.managed
    ? sessionsRef.current.find((session) => session.id === sessionId)
    : undefined;
  const managed = validateManagedTarget({
    requested: !!options?.managed,
    target: managedTarget,
    removingSessionIds: input.removingSessionIds,
  });
  if (managed.kind === "unavailable") return { kind: "managed-unavailable" };
  if (
    input.removingSessionIds.has(sessionId) ||
    input.switchingWorktrees.has(sessionId) ||
    input.isSwitchingNavigation(sessionId)
  ) {
    return { kind: "reject" };
  }
  const storedCurrent = options?.managed
    ? managedTarget
    : sessionsRef.current.find((session) => session.id === sessionId);
  if (trackAppRequest(storedCurrent, options)) return { kind: "reject" };
  if (
    options?.ciRepair &&
    storedCurrent &&
    (storedCurrent.busy ||
      storedCurrent.pendingSwitch ||
      isPreparingHandoff(storedCurrent))
  ) {
    return { kind: "reject" };
  }
  if (
    !storedCurrent ||
    storedCurrent.worktreeRemoved ||
    [...input.removingWorktreePaths].some((path) =>
      isEqualOrInside(sessionWorkCwd(storedCurrent), path),
    )
  ) {
    return { kind: "reject" };
  }
  const draftBlock = options?.draftBlockId
    ? storedCurrent.blocks.find(
        (block) =>
          block.id === options.draftBlockId &&
          block.role === "user" &&
          block.draft,
      )
    : undefined;
  if (options?.draftBlockId && !draftBlock) return { kind: "reject" };
  const draftCleared = draftBlock
    ? {
        ...storedCurrent,
        blocks: storedCurrent.blocks.filter(
          (block) => block.id !== draftBlock.id,
        ),
      }
    : storedCurrent;
  let current = options?.buildTarget
    ? withPlanBuildTarget(draftCleared, options.buildTarget)
    : draftCleared;
  const editedResend = options?.resendEdited
    ? createEditedResendAttempt(current, options.onResendRejected)
    : undefined;
  if (options?.resendEdited && !editedResend) return { kind: "reject" };
  const editedProviderTurnId = editedResend?.providerTurnId;
  if (editedResend) {
    current = { ...current, blocks: editedResend.blocks };
  }
  const intent = options?.intent ?? "default";
  if (intent === "orchestrate") {
    try {
      const run = orchestrator.forSession(sessionId);
      if (run && ["active", "paused"].includes(run.status)) {
        throw new Error(trNow("app.gate.proposal.stop_current"));
      }
    } catch (error) {
      return {
        kind: "status",
        text: error instanceof Error ? error.message : String(error),
      };
    }
  }
  const approvedPlan = options?.planBlockId
    ? current.blocks.find(
        (block) => block.id === options.planBlockId && block.role === "plan",
      )
    : undefined;
  if (intent === "build" && !approvedPlan?.text.trim()) {
    return { kind: "reject" };
  }
  if (options?.queuedMessageId) {
    const mode = options.followUpBehavior === "steer" ? "steer" : "dispatch";
    if (!queuedMessageForSubmit(current, options.queuedMessageId, mode)) {
      return { kind: "reject" };
    }
  }
  const noteCard =
    options && "noteCard" in options ? options.noteCard : current.noteCard;
  const handoffCard =
    options && "handoffCard" in options
      ? options.handoffCard
      : current.handoffCard;
  if (
    !text.trim() &&
    attachments.length === 0 &&
    !noteCard &&
    !handoffCard
  ) {
    return { kind: "reject" };
  }
  if (isPreparingHandoff(current)) return { kind: "reject" };

  return {
    kind: "accepted",
    candidate: {
      current,
      draftBlock,
      editedResend: editedResend ?? undefined,
      editedProviderTurnId,
      intent,
      approvedPlan,
      noteCard,
      handoffCard,
    },
  };
}

/** `/operator` only owns a plain turn outside an orchestration or inbox ask. */
export function operatorCommandBlocked(input: {
  sessionId: string;
  intent: SubmissionCandidate["intent"];
  operatorMatched: boolean;
  session: Session;
}): string | undefined {
  if (!input.operatorMatched) return undefined;
  if (
    input.intent !== "default" ||
    input.session.orchestrationLeadId ||
    input.session.inboxAsk ||
    orchestrator.run(input.sessionId)
  ) {
    return trNow("app.operator_conditional");
  }
  return undefined;
}

/**
 * A toolbar turn typed into a renamed project first resolves the folder
 * identity, then retries with the resolved path. The returned promise is the
 * submission result when a sync was needed; `undefined` means "not this gate".
 */
export function syncProjectLocationGate(input: {
  session: Session;
  options: SubmitOptions | undefined;
  sessionId: string;
  text: string;
  attachments: Attachment[];
  editedResend: SubmissionCandidate["editedResend"];
  projectLocationSyncs: RefObject<
    Map<string, Promise<ProjectLocationSync | null>>
  >;
  applyLocationChange: (from: string, to: string) => Promise<void>;
  submitAfterSync: Submit;
  events: {
    enqueue: HarnessEventQueue["enqueue"];
    flush: HarnessEventQueue["flush"];
  };
}): Promise<boolean> | undefined {
  const { session, options } = input;
  if (
    options?.projectLocationReady ||
    !looksLikeProject(session.cwd) ||
    session.worktreeCwd
  ) {
    return undefined;
  }
  const key = pathKey(session.cwd);
  let sync = input.projectLocationSyncs.current.get(key);
  if (!sync) {
    sync = synchronizeProjectLocation(session.cwd);
    input.projectLocationSyncs.current.set(key, sync);
    void sync.then(
      () => input.projectLocationSyncs.current.delete(key),
      () => input.projectLocationSyncs.current.delete(key),
    );
  }
  return submitAfterProjectSync({
    cwd: session.cwd,
    sync,
    applyLocationChange: input.applyLocationChange,
    submit: async () => {
      const accepted = await input.submitAfterSync(
        input.sessionId,
        input.text,
        input.attachments,
        { ...options, projectLocationReady: true },
      );
      if (!accepted) {
        input.editedResend?.reject();
        options?.onSettled?.({
          status: "failed",
          text: "",
          error: trNow("app.gate.turn.request_pending"),
        });
      }
      return accepted;
    },
    onError: (error: unknown) => {
      const message =
        error instanceof Error
          ? error.message
          : trNow("app.gate.folder.unavailable");
      input.events.enqueue(input.sessionId, {
        type: "session.error",
        message,
      });
      input.events.flush();
      input.editedResend?.reject();
      options?.onSettled?.({
        status: "failed",
        text: "",
        error: message,
      });
    },
  });
}

/** The harness is not connected: show the turn plus the offline notice. */
export function settleOfflineTurn(input: {
  sessionId: string;
  pendingSwitch: SubmissionCandidate["current"]["pendingSwitch"] | null;
  editedResend: SubmissionCandidate["editedResend"];
  onSettled: SubmitOptions["onSettled"];
}): true {
  const { pendingSwitch, editedResend } = input;
  if (pendingSwitch) {
    void forgetHarnessSession(pendingSwitch.from, input.sessionId);
  }
  editedResend?.reject();
  input.onSettled?.({
    status: "failed",
    text: "",
    error: trNow("app.gate.turn.harness_offline"),
  });
  return true;
}
