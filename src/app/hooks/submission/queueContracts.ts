import type { Dispatch, RefObject, SetStateAction } from "react";
import type { HarnessEventQueue } from "../../model/harnessFlush";
import type { SubmitOptions } from "../../model/submission";
import type { SubmissionAcceptance } from "../../model/submissionAcceptance";
import type {
  Attachment,
  QueuedMessage,
  Session,
} from "../../../features/sessions/model/session";
import type { SubmissionPlan } from "./types";

export type QueueSubmission = {
  sessionId: string;
  text: string;
  attachments: Attachment[];
  options: SubmitOptions | undefined;
  current: Session;
  plan: SubmissionPlan;
  sessionsRef: RefObject<Session[]>;
  setSessions: Dispatch<SetStateAction<Session[]>>;
  turnGen: RefObject<Map<string, number>>;
  enqueueHarnessEvent: HarnessEventQueue["enqueue"];
  flushHarnessEvents: HarnessEventQueue["flush"];
  dismissNoticesForContinuedSession: (sessionId: string) => void;
};

export type QueueAdmission =
  | { matched: false }
  | { matched: true; acceptance: SubmissionAcceptance };

export const NOT_MATCHED: QueueAdmission = { matched: false };

export function queuedMessage(
  text: string,
  attachments: Attachment[],
  plan: SubmissionPlan,
): QueuedMessage {
  return {
    id: crypto.randomUUID(),
    text,
    attachments,
    noteCard: plan.noteCard,
    handoffCard: plan.handoffCard,
    intent: plan.intent,
  };
}

/** Apply one session update and publish the new list to the ref and the UI. */
export function changeSession(
  input: QueueSubmission,
  sessionId: string,
  update: (session: Session) => Session,
): void {
  const next = input.sessionsRef.current.map((session) =>
    session.id === sessionId ? update(session) : session,
  );
  input.sessionsRef.current = next;
  input.setSessions(next);
}

/** Commit a list built from the current ref, keeping both copies in sync. */
export function replaceSessions(
  input: QueueSubmission,
  next: Session[],
): void {
  input.sessionsRef.current = next;
  input.setSessions(next);
}
