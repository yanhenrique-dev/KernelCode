import type { Dispatch, RefObject, SetStateAction } from "react";
import type { SubmitOptions } from "../../model/submission";
import type { ControlOutcome } from "../../../features/orchestration/model/orchestration";
import { orchestrator } from "../../../features/orchestration/model/orchestration";
import type { OrchestrationProposal } from "../../../features/orchestration/model/orchestrationPlan";
import type { EditedResendAttempt } from "../../../features/sessions/model/editLastTurn";
import type {
  Session,
  TurnIntent,
} from "../../../features/sessions/model/session";
import type { HarnessEventQueue } from "../../model/harnessFlush";
import type { HarnessEvent } from "../../../integrations/harness";
import { restoreOptimisticSession } from "./optimistic";

/**
 * Mutable turn facts shared by the event router, the runner and the result
 * finalizer. Kept in one object so the streaming callbacks and the settlement
 * read the same values the original closure captured.
 */
export type TurnEventState = {
  controlText: string;
  controlOutcome: ControlOutcome;
  proposalText: string;
  nativeProposalText: string;
  nativePlanSeen: boolean;
  providerFailureSeen: boolean;
};

export type TurnEventRouterInput = {
  sessionId: string;
  gen: number;
  turnGen: RefObject<Map<string, number>>;
  state: TurnEventState;
  proposalDraft: OrchestrationProposal | undefined;
  intent: TurnIntent;
  planEventKey: string;
  editedResend: EditedResendAttempt | undefined;
  wrapText: string | null;
  workCwd: string;
  onSettled: SubmitOptions["onSettled"];
  enqueueHarnessEvent: HarnessEventQueue["enqueue"];
  revealHandoff: (brief: string) => void;
  nudgeOpenEditors: (event: HarnessEvent, cwd: string) => void;
  trackSessionEdits: (
    sessionId: string,
    cwd: string,
    event: HarnessEvent,
  ) => void;
  commitSubmittedTurn: () => void;
  sessionsRef: RefObject<Session[]>;
  setSessions: Dispatch<SetStateAction<Session[]>>;
};

export type TurnEventRouter = {
  routeTurnEvent: (event: HarnessEvent) => void;
  acceptEditedResend: () => void;
  recoverEditedResend: () => void;
};

/** Hold proposal text back and give plan replies a stable turn key. */
function routePlanEvent(
  input: TurnEventRouterInput,
  event: HarnessEvent,
): HarnessEvent | null {
  const { state } = input;
  if (event.type === "session.error") state.providerFailureSeen = true;
  if (input.proposalDraft) {
    if (event.type === "message.delta") {
      state.proposalText = (state.proposalText + event.text).slice(-200_000);
      return null;
    }
    if (event.type === "message.completed") {
      state.proposalText += "\n";
      return null;
    }
    if (event.type === "plan") {
      state.nativeProposalText = event.append
        ? state.nativeProposalText + event.text
        : event.text;
      return null;
    }
  }
  if (input.intent !== "plan") return event;
  if (event.type === "plan") {
    state.nativePlanSeen = true;
    return {
      ...event,
      key: input.planEventKey,
    };
  }
  return event;
}

/** Observe the turn, keep the control transcript and forward routed events. */
function applyTurnEvent(
  input: TurnEventRouterInput,
  event: HarnessEvent,
): void {
  const { state } = input;
  orchestrator.observe(input.sessionId, event);
  if (input.onSettled && event.type === "message.delta")
    state.controlText = (state.controlText + event.text).slice(-20_000);
  if (input.onSettled && event.type === "message.completed")
    state.controlText += "\n";
  if (event.type === "session.error")
    state.controlOutcome.error = event.message;
  if (
    input.wrapText !== null &&
    (event.type === "session.started" ||
      event.type === "session.providerBound")
  ) {
    input.revealHandoff(input.wrapText);
  }
  input.nudgeOpenEditors(event, input.workCwd);
  if (!orchestrator.forSession(input.sessionId))
    input.trackSessionEdits(input.sessionId, input.workCwd, event);
  const routed = routePlanEvent(input, event);
  if (routed) input.enqueueHarnessEvent(input.sessionId, routed);
}

/**
 * Route one provider event into the session. Events that arrive while an
 * edited resend is waiting for acceptance are buffered, then replayed in
 * order from the same synchronous boundary that commits the new user turn.
 */
export function createTurnEventRouter(
  input: TurnEventRouterInput,
): TurnEventRouter {
  const pendingEditedEvents: HarnessEvent[] = [];

  const routeTurnEvent = (event: HarnessEvent) => {
    if (input.turnGen.current.get(input.sessionId) !== input.gen) return;
    if (input.editedResend && !input.editedResend.isAccepted()) {
      pendingEditedEvents.push(event);
      return;
    }
    applyTurnEvent(input, event);
  };

  const acceptEditedResend = () => {
    if (!input.editedResend || input.editedResend.isAccepted()) return;
    input.commitSubmittedTurn();
    input.editedResend.markAccepted();
    for (const event of pendingEditedEvents) applyTurnEvent(input, event);
    pendingEditedEvents.length = 0;
  };

  const recoverEditedResend = () => {
    if (!input.editedResend || input.editedResend.isAccepted()) return;
    pendingEditedEvents.length = 0;
    const previous = input.sessionsRef.current.find(
      (session) => session.id === input.sessionId,
    );
    const recovered = previous
      ? input.editedResend.recoverAfterFailure(previous)
      : undefined;
    restoreOptimisticSession({
      sessionId: input.sessionId,
      recovered,
      setSessions: input.setSessions,
    });
  };

  return { routeTurnEvent, acceptEditedResend, recoverEditedResend };
}
