import type { Dispatch, RefObject, SetStateAction } from "react";
import type { Submit, SubmitOptions } from "../../model/submission";
import type { SubmissionAcceptance } from "../../model/submissionAcceptance";
import type { ProjectLocationSync } from "../../../features/projects/data/projectLocation";
import type { EditedResendCoordinator } from "../../../features/sessions/model/editLastTurn";
import { saveRecentModelChoice } from "../../../features/sessions/model/models";
import type { Attachment, Session } from "../../../features/sessions/model/session";
import type { HarnessEventQueue } from "../../model/harnessFlush";
import { gateSubmission, operatorCommandBlocked, syncProjectLocationGate } from "./gate";
import { settleManagedFailure } from "./managed";
import {
  buildSubmissionPlan,
  classifySubmission,
  planMonoRotation,
} from "./plan";
import { admitQueuedSubmission } from "./queue";
import type {
  SubmissionCandidate,
  SubmissionPlan,
} from "./types";

export type SubmissionPorts = {
  sessionsRef: RefObject<Session[]>;
  setSessions: Dispatch<SetStateAction<Session[]>>;
  removingSessionIds: ReadonlySet<string>;
  removingWorktreePaths: ReadonlySet<string>;
  switchingWorktrees: ReadonlyMap<string, string>;
  isSwitchingNavigation: (sessionId: string) => boolean;
  editedResends: Pick<EditedResendCoordinator, "isActive">;
  enqueueHarnessEvent: HarnessEventQueue["enqueue"];
  flushHarnessEvents: HarnessEventQueue["flush"];
  turnGen: RefObject<Map<string, number>>;
  dismissNoticesForContinuedSession: (sessionId: string) => void;
  projectLocationSyncs: RefObject<
    Map<string, Promise<ProjectLocationSync | null>>
  >;
  applyProjectLocationChange: (from: string, to: string) => Promise<void>;
  submitAfterProjectSync: () => Submit;
};

export type SubmissionDecision =
  | { kind: "acceptance"; acceptance: SubmissionAcceptance }
  | {
      kind: "ready";
      candidate: SubmissionCandidate;
      plan: SubmissionPlan;
      monoRotation: ReturnType<typeof planMonoRotation>;
    };

/**
 * Decide where a submission belongs before the turn runs: remote delegation,
 * gates, Mono/local queue admission, project sync, then the prompt plan.
 */
export function prepareSubmission(input: {
  sessionId: string;
  text: string;
  attachments: Attachment[];
  options: SubmitOptions | undefined;
  ports: SubmissionPorts;
}): SubmissionDecision {
  const { sessionId, text, attachments, options, ports } = input;
  const gate = gateSubmission({
    sessionId,
    text,
    attachments,
    options,
    sessionsRef: ports.sessionsRef,
    removingSessionIds: ports.removingSessionIds,
    removingWorktreePaths: ports.removingWorktreePaths,
    switchingWorktrees: ports.switchingWorktrees,
    isSwitchingNavigation: ports.isSwitchingNavigation,
    editedResends: ports.editedResends,
    flushEvents: ports.flushHarnessEvents,
  });
  if (gate.kind === "remote") {
    return { kind: "acceptance", acceptance: gate.acceptance };
  }
  if (gate.kind === "reject") {
    return { kind: "acceptance", acceptance: false };
  }
  if (gate.kind === "managed-unavailable") {
    return { kind: "acceptance", acceptance: settleManagedFailure(options) };
  }
  if (gate.kind === "status") {
    ports.enqueueHarnessEvent(sessionId, {
      type: "status",
      text: gate.text,
    });
    ports.flushHarnessEvents();
    return { kind: "acceptance", acceptance: false };
  }

  const { candidate } = gate;
  const current = candidate.current;
  saveRecentModelChoice(current.harness, current.model);
  const classification = classifySubmission({
    session: current,
    text,
    options,
    noteCard: candidate.noteCard,
  });
  const operatorError = operatorCommandBlocked({
    sessionId,
    intent: candidate.intent,
    operatorMatched: classification.operatorCommand.matched,
    session: current,
  });
  if (operatorError) {
    ports.enqueueHarnessEvent(sessionId, {
      type: "status",
      text: operatorError,
    });
    ports.flushHarnessEvents();
    return { kind: "acceptance", acceptance: false };
  }
  const plan = buildSubmissionPlan({
    candidate,
    classification,
    options,
    attachments,
  });
  const admission = admitQueuedSubmission({
    sessionId,
    text,
    attachments,
    options,
    current,
    plan,
    sessionsRef: ports.sessionsRef,
    setSessions: ports.setSessions,
    turnGen: ports.turnGen,
    enqueueHarnessEvent: ports.enqueueHarnessEvent,
    flushHarnessEvents: ports.flushHarnessEvents,
    dismissNoticesForContinuedSession: ports.dismissNoticesForContinuedSession,
  });
  if (admission.matched) {
    return { kind: "acceptance", acceptance: admission.acceptance };
  }

  const projectSync = syncProjectLocationGate({
    session: current,
    options,
    sessionId,
    text,
    attachments,
    editedResend: candidate.editedResend,
    projectLocationSyncs: ports.projectLocationSyncs,
    applyLocationChange: ports.applyProjectLocationChange,
    submitAfterSync: (...args) =>
      ports.submitAfterProjectSync()(...args),
    events: {
      enqueue: ports.enqueueHarnessEvent,
      flush: ports.flushHarnessEvents,
    },
  });
  if (projectSync) {
    return { kind: "acceptance", acceptance: projectSync };
  }

  // A Mono's chat never ends, but the provider session behind it does:
  // once it fills most of the model's context window, this turn starts
  // a fresh one, briefed on where the conversation was.
  return {
    kind: "ready",
    candidate,
    plan,
    monoRotation: planMonoRotation({
      sessionId,
      session: current,
      mono: plan.mono,
      pendingSwitch: plan.pendingSwitch,
      editedResend: candidate.editedResend,
    }),
  };
}
