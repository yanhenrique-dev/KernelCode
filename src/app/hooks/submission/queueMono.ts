import { inboxAskPrompt } from "../../../features/inbox/model/inboxAsk";
import {
  acknowledgeMonoMessage,
  enqueueMonoMessage,
} from "../../../features/monos/model/monoMessaging";
import {
  displayAttachments,
  prepareAttachments,
} from "../../../features/sessions/model/attachments";
import { deliverQueuedFollowUp } from "../../../features/sessions/model/queuedFollowUp";
import { canSteerQueuedHead } from "../../../features/sessions/model/messageQueue";
import { preparePrompt } from "../../../features/sessions/model/promptPreparation";
import { upsertSession } from "../../../features/sessions/data/sessionStore";
import {
  canSteerHarness,
  steerHarnessTurn,
} from "../../../integrations/harness";
import { userTurnCards } from "../../model/submissionFacts";
import {
  changeSession,
  NOT_MATCHED,
  queuedMessage,
  type QueueAdmission,
  type QueueSubmission,
} from "./queueContracts";

/**
 * A Mono accepts consecutive messages before its provider is connected.
 * The pending head is delivered once ready; later messages cannot overtake it.
 */
export function admitMonoPendingMessage(
  input: QueueSubmission,
): QueueAdmission {
  const { sessionId, text, attachments, options, current, plan } = input;
  if (
    !(
      plan.mono &&
      !options?.queuedMessageId &&
      (current.busy || current.queuedMessages?.length)
    )
  ) {
    return NOT_MATCHED;
  }
  const next = input.sessionsRef.current.map((session) =>
    session.id === sessionId
      ? enqueueMonoMessage(
          {
            ...session,
            inboxCard: plan.rawCommand ? session.inboxCard : undefined,
            noteCard: plan.rawCommand ? session.noteCard : undefined,
            handoffCard: plan.rawCommand ? session.handoffCard : undefined,
          },
          queuedMessage(text, attachments, plan),
          plan.rawCommand ? undefined : userTurnCards(plan.noteCard),
        )
      : session,
  );
  input.sessionsRef.current = next;
  input.setSessions(next);
  input.dismissNoticesForContinuedSession(sessionId);
  return { matched: true, acceptance: true };
}

/** Steer the head of a Mono's local queue into the running provider turn. */
export function steerMonoQueuedHead(input: QueueSubmission): QueueAdmission {
  const { sessionId, attachments, options, current, plan } = input;
  if (!(plan.mono && current.busy && options?.queuedMessageId)) {
    return NOT_MATCHED;
  }
  const message = current.queuedMessages?.find(
    (entry) => entry.id === options.queuedMessageId,
  );
  if (
    !message ||
    !canSteerQueuedHead(current) ||
    !canSteerHarness(current.harness) ||
    plan.operatorCommand.matched
  ) {
    return { matched: true, acceptance: false };
  }
  const gen = input.turnGen.current.get(sessionId);
  return {
    matched: true,
    acceptance: deliverQueuedFollowUp({
      message,
      current: () =>
        input.sessionsRef.current.find((session) => session.id === sessionId),
      isCurrentTurn: () => input.turnGen.current.get(sessionId) === gen,
      prepare: async () => {
        const latest = input.sessionsRef.current.find(
          (session) => session.id === sessionId,
        );
        if (latest) await upsertSession(latest);
        return {
          attachments: await prepareAttachments(attachments),
          ...(await preparePrompt(plan.harnessText, {
            harness: current.harness,
            sessionId,
            cwd: plan.initialWorkCwd,
          })),
        };
      },
      steer: (prepared) =>
        steerHarnessTurn({
          harness: current.harness,
          sessionId,
          cwd: plan.initialWorkCwd,
          model: current.model,
          modelSettings: current.modelSettings,
          text: inboxAskPrompt(
            plan.rawCommand ? undefined : current.inboxAsk,
            prepared.text,
          ),
          attachments: prepared.attachments,
          skillIds: prepared.skillIds,
        }),
      delivered: () => {
        changeSession(input, sessionId, (session) =>
          acknowledgeMonoMessage(session, message, {
            mode: "follow-up",
            text: plan.submittedText,
            attachments: displayAttachments(attachments),
            cards: userTurnCards(plan.noteCard),
          }),
        );
        input.flushHarnessEvents();
      },
      deferred: () =>
        changeSession(input, sessionId, (session) => ({
          ...session,
          turnReady: false,
        })),
      failed: (error) =>
        changeSession(input, sessionId, (session) => ({
          ...session,
          queueStatus: "paused",
          queuedMessages: session.queuedMessages?.map((entry) =>
            entry.id === message.id ? { ...entry, error } : entry,
          ),
        })),
    }),
  };
}
