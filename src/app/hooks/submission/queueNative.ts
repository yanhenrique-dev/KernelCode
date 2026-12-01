import { inboxAskPrompt } from "../../../features/inbox/model/inboxAsk";
import { prepareAttachments } from "../../../features/sessions/model/attachments";
import { preparePrompt } from "../../../features/sessions/model/promptPreparation";
import type { Session } from "../../../features/sessions/model/session";
import {
  appendSteerUser,
  canQueueHarnessTurn,
  queueHarnessTurn,
} from "../../../integrations/harness";
import { userTurnCards } from "../../model/submissionFacts";
import {
  replaceSessions,
  type QueueSubmission,
} from "./queueContracts";

/**
 * Hand a follow-up to the provider's native queue when it has one. The
 * provider owns delivery from that point; this module only records the
 * optimistic row and its admission id.
 */
export function admitNativeQueue(input: QueueSubmission): boolean {
  const { sessionId, attachments, current, plan } = input;
  const nativeQueue =
    !plan.mono &&
    plan.intent === "default" &&
    !plan.rawCommand &&
    !plan.operatorCommand.matched &&
    !current.worktreePreparing &&
    !current.queuedMessages?.length &&
    canQueueHarnessTurn({
      harness: current.harness,
      sessionId,
      cwd: plan.initialWorkCwd,
      model: current.model,
      modelSettings: current.modelSettings,
      runtimeMode: current.runtimeMode,
    });
  if (!nativeQueue) return false;
  // The provider owns the queue now. Keep the row visible here until its own
  // user-message event says the turn started, then move the block into the
  // transcript at that exact point; appending it now would place it before
  // the running turn's answer.
  const cards = userTurnCards(plan.noteCard);
  const admittedBlock = appendSteerUser(
    { ...current, blocks: [] },
    plan.submittedText,
    plan.visible,
    cards,
  ).blocks[0];
  const queuedId = crypto.randomUUID();
  const nextSessions: Session[] = input.sessionsRef.current.map(
    (session): Session => {
      if (session.id !== sessionId) return session;
      return {
        ...session,
        inboxCard: undefined,
        noteCard: undefined,
        handoffCard: undefined,
        queuedMessages: [
          ...(session.queuedMessages ?? []),
          {
            id: queuedId,
            text: plan.submittedText,
            attachments,
            noteCard: plan.noteCard,
            handoffCard: plan.handoffCard,
            intent: plan.intent,
            admitted: true,
            admittedBlock,
          },
        ],
        queueStatus:
          session.queueStatus === "paused" ? "paused" : "active",
      };
    },
  );
  replaceSessions(input, nextSessions);
  input.dismissNoticesForContinuedSession(sessionId);
  void (async () => {
    try {
      const prepared = await prepareAttachments(attachments);
      const prompt = await preparePrompt(plan.harnessText, {
        harness: current.harness,
        sessionId,
        cwd: plan.initialWorkCwd,
      });
      const admittedId = await queueHarnessTurn({
        harness: current.harness,
        sessionId,
        cwd: plan.initialWorkCwd,
        model: current.model,
        modelSettings: current.modelSettings,
        runtimeMode: current.runtimeMode,
        ephemeral: current.ephemeral === true,
        text: inboxAskPrompt(current.inboxAsk, prompt.text),
        attachments: prepared,
        skillIds: prompt.skillIds,
      });
      const updated: Session[] = input.sessionsRef.current.map(
        (session): Session =>
          session.id === sessionId
            ? {
                ...session,
                queuedMessages: session.queuedMessages?.map((entry) =>
                  entry.id === queuedId
                    ? { ...entry, admittedId }
                    : entry,
                ),
              }
            : session,
      );
      replaceSessions(input, updated);
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : `${current.harness} could not queue the follow-up`;
      const failed: Session[] = input.sessionsRef.current.map(
        (session): Session =>
          session.id === sessionId
            ? {
                ...session,
                queueStatus: "paused",
                queuedMessages: session.queuedMessages?.map((entry) =>
                  entry.id === queuedId
                    ? { ...entry, admitted: false, error: message }
                    : entry,
                ),
              }
            : session,
      );
      replaceSessions(input, failed);
      input.enqueueHarnessEvent(sessionId, {
        type: "session.error",
        message,
      });
      input.flushHarnessEvents();
    }
  })();
  return true;
}
