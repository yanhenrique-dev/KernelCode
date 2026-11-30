import type { Dispatch, RefObject, SetStateAction } from "react";
import { trNow } from "../../model/localeNow";
import type { SubmitOptions } from "../../model/submission";
import type { HarnessEventQueue } from "../../model/harnessFlush";
import type {
  Attachment,
  HarnessId,
  Session,
} from "../../../features/sessions/model/session";
import type { EditedResendCoordinator } from "../../../features/sessions/model/editLastTurn";
import type { OrchestrationProposal } from "../../../features/orchestration/model/orchestrationPlan";
import type { MonoRotation } from "../../../features/monos/model/monoRotation";
import {
  cancelHarnessTurn,
  canRewindHarnessLastTurn,
} from "../../../integrations/harness";
import type {
  SessionSubmitDeps,
  SubmissionCandidate,
  SubmissionPlan,
} from "./types";
import type { TurnEventRouter, TurnEventState } from "./events";
import { settleOfflineTurn } from "./gate";
import { buildProposalDraft, insertProposalDraft } from "./plan";
import {
  buildOptimisticTurn,
  commitOptimistic,
  lockEditedResend,
} from "./optimistic";

export type SubmissionTurnPorts = {
  sessionsRef: RefObject<Session[]>;
  setSessions: Dispatch<SetStateAction<Session[]>>;
  activeSessionIdRef: RefObject<string | undefined>;
  switchingWorktrees: RefObject<Map<string, string>>;
  turnGen: RefObject<Map<string, number>>;
  stopSettlingRef: RefObject<Map<string, Promise<unknown>>>;
  workspacePins: RefObject<Map<string, string>>;
  enqueueHarnessEvent: HarnessEventQueue["enqueue"];
  flushHarnessEvents: HarnessEventQueue["flush"];
  dismissNoticesForContinuedSession: (sessionId: string) => void;
  editedResends: EditedResendCoordinator;
  helpers: SessionSubmitDeps["helpers"];
};

export type SubmissionTurnInput = {
  sessionId: string;
  text: string;
  attachments: Attachment[];
  options: SubmitOptions | undefined;
  candidate: SubmissionCandidate;
  plan: SubmissionPlan;
  monoRotation:
    | { rotation: MonoRotation; brief: (sessionId: string) => string }
    | undefined;
  ports: SubmissionTurnPorts;
};

export type TurnHandoff = { from: HarnessId; to: HarnessId; text: string };

export type TurnRun = {
  sessionId: string;
  gen: number;
  current: Session;
  workCwd: string;
  wrap: TurnHandoff | null;
  proposalId: string | undefined;
  proposalDraft: OrchestrationProposal | undefined;
  checkpointTurnId: string | undefined;
  buildSucceeded: boolean;
  completedProposal: OrchestrationProposal | undefined;
  planEventKey: string;
  state: TurnEventState;
  events: TurnEventRouter | undefined;
};

export type TurnContext = {
  input: SubmissionTurnInput;
  run: TurnRun;
  ports: SubmissionTurnPorts;
};

export type StartedTurn = {
  run: TurnRun;
  commitSubmittedTurn: () => void;
};

export function isCurrent(
  input: SubmissionTurnInput,
  run: TurnRun,
): boolean {
  return input.ports.turnGen.current.get(input.sessionId) === run.gen;
}

/** The mutable facts of a turn before the provider has produced any event. */
export function initialTurnState(): TurnEventState {
  return {
    controlText: "",
    controlOutcome: {
      status: "failed",
      text: "",
      error: trNow("app.gate.turn.failed"),
    },
    proposalText: "",
    nativeProposalText: "",
    nativePlanSeen: false,
    providerFailureSeen: false,
  };
}

/**
 * Take an accepted submission through its optimistic state. Returns `null`
 * once an offline turn has already been settled, so no provider work starts.
 */
export function beginSubmissionTurn(
  input: SubmissionTurnInput,
): StartedTurn | null {
  const { candidate, plan, ports, sessionId } = input;
  const { editedResend, intent } = candidate;
  const gen = (ports.turnGen.current.get(sessionId) ?? 0) + 1;
  ports.turnGen.current.set(sessionId, gen);

  const proposalId =
    intent === "orchestrate" ? crypto.randomUUID() : undefined;
  const proposalDraft: OrchestrationProposal | undefined = proposalId
    ? buildProposalDraft({
        proposalId,
        sessionId,
        session: candidate.current,
        checkoutCwd: plan.initialWorkCwd,
        request: plan.harnessText,
      })
    : undefined;

  if (plan.pendingSwitch && candidate.current.busy) {
    void cancelHarnessTurn(plan.pendingSwitch.from, sessionId);
  }

  ports.dismissNoticesForContinuedSession(sessionId);
  const optimisticTurn = buildOptimisticTurn({
    sessionId,
    candidate,
    plan,
    options: input.options,
  });
  const commitSubmittedTurn = () =>
    commitOptimistic({ turn: optimisticTurn, setSessions: ports.setSessions });
  if (!input.options?.resendEdited) {
    commitSubmittedTurn();
  }

  if (!plan.live) {
    settleOfflineTurn({
      sessionId,
      pendingSwitch: plan.pendingSwitch,
      editedResend,
      onSettled: input.options?.onSettled,
    });
    return null;
  }
  if (editedResend && canRewindHarnessLastTurn(candidate.current.harness)) {
    ports.editedResends.start(sessionId);
    lockEditedResend({
      sessionId,
      sessionsRef: ports.sessionsRef,
      setSessions: ports.setSessions,
    });
  }
  if (proposalId && proposalDraft) {
    insertProposalDraft({
      sessionId,
      proposalId,
      draft: proposalDraft,
      setSessions: ports.setSessions,
    });
  }

  const run: TurnRun = {
    sessionId,
    gen,
    current: candidate.current,
    workCwd: plan.initialWorkCwd,
    wrap: null,
    proposalId,
    proposalDraft,
    checkpointTurnId: undefined,
    buildSucceeded: false,
    completedProposal: undefined,
    planEventKey: "",
    state: initialTurnState(),
    events: undefined,
  };
  return { run, commitSubmittedTurn };
}
