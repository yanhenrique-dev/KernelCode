import type { Dispatch, RefObject, SetStateAction } from "react";
import { trNow } from "../../model/localeNow";
import type { SubmitOptions } from "../../model/submission";
import type { SubmissionAcceptance } from "../../model/submissionAcceptance";
import type { HarnessEventQueue } from "../../model/harnessFlush";
import { inboxAskPrompt } from "../../../features/inbox/model/inboxAsk";
import { acknowledgeMonoMessage, enqueueMonoMessage } from "../../../features/monos/model/monoMessaging";
import { displayAttachments, prepareAttachments } from "../../../features/sessions/model/attachments";
import { deliverQueuedFollowUp } from "../../../features/sessions/model/queuedFollowUp";
import {
  canSteerQueuedHead,
  dequeueQueuedMessage,
} from "../../../features/sessions/model/messageQueue";
import { preparePrompt } from "../../../features/sessions/model/promptPreparation";
import type {
  Attachment,
  QueuedMessage,
  Session,
} from "../../../features/sessions/model/session";
import { loadFollowUpBehavior } from "../../../features/settings/model/settings";
import { upsertSession } from "../../../features/sessions/data/sessionStore";
import { appendSteerUser } from "../../../integrations/harness";
import {
  canQueueHarnessTurn,
  canSteerHarness,
  isLiveHarness,
  queueHarnessTurn,
  steerHarnessTurn,
  TurnNotReadyError,
} from "../../../integrations/harness";
import { userTurnCards } from "../../model/submissionFacts";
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

const NOT_MATCHED: QueueAdmission = { matched: false };

function queuedMessage(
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
  const change = (update: (session: Session) => Session) => {
    const next = input.sessionsRef.current.map((session) =>
      session.id === sessionId ? update(session) : session,
    );
    input.sessionsRef.current = next;
    input.setSessions(next);
  };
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
        change((session) =>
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
        change((session) => ({ ...session, turnReady: false })),
      failed: (error) =>
        change((session) => ({
          ...session,
          queueStatus: "paused",
          queuedMessages: session.queuedMessages?.map((entry) =>
            entry.id === message.id ? { ...entry, error } : entry,
          ),
        })),
    }),
  };
}

/** Run the three local admissions in their original precedence order. */
export function admitQueuedSubmission(
  input: QueueSubmission,
): QueueAdmission {
  const monoPending = admitMonoPendingMessage(input);
  if (monoPending.matched) return monoPending;
  const monoSteer = steerMonoQueuedHead(input);
  if (monoSteer.matched) return monoSteer;
  return admitBusySubmission(input);
}

/**
 * A busy session either hands the prompt to the provider's native queue, keeps
 * it in the local queue, or steers it into the running turn. This module owns
 * admission only; `useSessionQueue` still owns draining the local queue.
 */
export function admitBusySubmission(input: QueueSubmission): QueueAdmission {
  const { sessionId, text, attachments, options, current, plan } = input;
  if (!(current.busy && !plan.pendingSwitch)) return NOT_MATCHED;
  if (
    plan.operatorCommand.matched &&
    options?.queuedMessageId &&
    options.followUpBehavior === "steer"
  ) {
    input.enqueueHarnessEvent(sessionId, {
      type: "status",
      text: trNow("app.operator_queued"),
    });
    input.flushHarnessEvents();
    return { matched: true, acceptance: false };
  }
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
  if (nativeQueue) {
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
    input.sessionsRef.current = nextSessions;
    input.setSessions(nextSessions);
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
        input.sessionsRef.current = updated;
        input.setSessions(updated);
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
        input.sessionsRef.current = failed;
        input.setSessions(failed);
        input.enqueueHarnessEvent(sessionId, {
          type: "session.error",
          message,
        });
        input.flushHarnessEvents();
      }
    })();
    return { matched: true, acceptance: true };
  }
  const steerable =
    isLiveHarness(current.harness) && canSteerHarness(current.harness);
  const followUpBehavior =
    current.worktreePreparing ||
    plan.intent === "plan" ||
    plan.intent === "orchestrate" ||
    plan.operatorCommand.matched
      ? "queue"
      : // The agent has yielded and only background work is left, which
        // may never end (a dev server). Queuing would park the message
        // behind it, so hand it to the agent now.
        current.backgroundTasks?.length
        ? "steer"
        : // Messaging a Mono mid-reply is like texting a friend twice:
          // it reads the new message now, or right after if it can't.
          plan.mono
          ? steerable
            ? "steer"
            : "queue"
          : (options?.followUpBehavior ?? loadFollowUpBehavior());
  if (followUpBehavior === "queue") {
    input.setSessions((prev) =>
      prev.map((session) =>
        session.id === sessionId
          ? {
              ...session,
              inboxCard: plan.rawCommand ? session.inboxCard : undefined,
              noteCard: plan.rawCommand ? session.noteCard : undefined,
              handoffCard: plan.rawCommand
                ? session.handoffCard
                : undefined,
              queuedMessages: [
                ...(session.queuedMessages ?? []),
                queuedMessage(text, attachments, plan),
              ],
              queueStatus:
                session.queueStatus === "paused" ? "paused" : "active",
            }
          : session,
      ),
    );
    input.dismissNoticesForContinuedSession(sessionId);
    return { matched: true, acceptance: true };
  }
  if (!steerable) {
    // Harnesses that cannot steer (fx) used to drop the message on the
    // floor here, so a follow-up sent mid-turn just vanished. Say so.
    input.enqueueHarnessEvent(sessionId, {
      type: "status",
      text: trNow("app.session.followup_midturn", {
        harness: current.harness,
      }),
    });
    input.flushHarnessEvents();
    return { matched: true, acceptance: false };
  }
  input.dismissNoticesForContinuedSession(sessionId);
  const cards = userTurnCards(plan.noteCard);
  const queued = options?.queuedMessageId
    ? current.queuedMessages?.find(
        (message) => message.id === options.queuedMessageId,
      )
    : undefined;
  const gen = input.turnGen.current.get(sessionId);
  let optimisticBlockId: string | undefined;
  const nextSessions = input.sessionsRef.current.map((session) => {
    if (session.id !== sessionId) return session;
    let next: Session = {
      ...session,
      inboxCard: plan.rawCommand ? session.inboxCard : undefined,
      noteCard: plan.rawCommand ? session.noteCard : undefined,
      handoffCard: plan.rawCommand ? session.handoffCard : undefined,
    };
    if (options?.queuedMessageId) {
      next = dequeueQueuedMessage(next, options.queuedMessageId);
    }
    const appended = appendSteerUser(
      next,
      plan.submittedText,
      plan.visible,
      cards,
    );
    optimisticBlockId = appended.blocks[appended.blocks.length - 1]?.id;
    return appended;
  });
  input.sessionsRef.current = nextSessions;
  input.setSessions(nextSessions);
  const isCurrentTurn = () => {
    const session = input.sessionsRef.current.find(
      (entry) => entry.id === sessionId,
    );
    return (
      input.turnGen.current.get(sessionId) === gen &&
      !!session &&
      session.busy &&
      !session.pendingSwitch
    );
  };
  // The optimistic block only previews a steer the provider has not confirmed.
  // On failure it goes away and the queued row returns to the head with the
  // error, so retrying sends it again instead of leaving a ghost turn behind.
  const restore = (failure?: { error: string } | { deferred: true }): void => {
    const blockId = optimisticBlockId;
    const updated = input.sessionsRef.current.map((session) => {
      if (session.id !== sessionId) return session;
      let next =
        blockId === undefined
          ? session
          : {
              ...session,
              blocks: session.blocks.filter((block) => block.id !== blockId),
            };
      if (queued) {
        next = {
          ...next,
          queuedMessages: [
            failure && "error" in failure
              ? { ...queued, error: failure.error }
              : queued,
            ...(next.queuedMessages ?? []).filter(
              (entry) => entry.id !== queued.id,
            ),
          ],
          ...(failure && "error" in failure
            ? { queueStatus: "paused" as const }
            : {}),
        };
      }
      if (failure && "deferred" in failure) {
        next = { ...next, turnReady: false };
      }
      return next;
    });
    input.sessionsRef.current = updated;
    input.setSessions(updated);
  };
  void (async () => {
    try {
      const prepared = await prepareAttachments(attachments);
      if (!isCurrentTurn()) {
        restore();
        return;
      }
      const prompt = await preparePrompt(plan.harnessText, {
        harness: current.harness,
        sessionId,
        cwd: plan.initialWorkCwd,
      });
      if (!isCurrentTurn()) {
        restore();
        return;
      }
      await steerHarnessTurn({
        harness: current.harness,
        sessionId,
        cwd: plan.initialWorkCwd,
        model: current.model,
        modelSettings: current.modelSettings,
        text: inboxAskPrompt(
          plan.rawCommand ? undefined : current.inboxAsk,
          prompt.text,
        ),
        attachments: prepared,
        skillIds: prompt.skillIds,
      });
    } catch (error: unknown) {
      if (!isCurrentTurn()) {
        restore();
        return;
      }
      if (error instanceof TurnNotReadyError) {
        restore({ deferred: true });
        return;
      }
      const message =
        error instanceof Error
          ? error.message
          : `${current.harness} could not steer the active turn`;
      restore({ error: message });
      input.enqueueHarnessEvent(sessionId, {
        type: "session.error",
        message,
      });
      input.flushHarnessEvents();
    }
  })();
  return { matched: true, acceptance: true };
}
