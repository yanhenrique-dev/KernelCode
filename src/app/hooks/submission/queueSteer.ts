import { inboxAskPrompt } from "../../../features/inbox/model/inboxAsk";
import { prepareAttachments } from "../../../features/sessions/model/attachments";
import { dequeueQueuedMessage } from "../../../features/sessions/model/messageQueue";
import { preparePrompt } from "../../../features/sessions/model/promptPreparation";
import type { Session } from "../../../features/sessions/model/session";
import {
  appendSteerUser,
  steerHarnessTurn,
  TurnNotReadyError,
} from "../../../integrations/harness";
import { userTurnCards } from "../../model/submissionFacts";
import type { QueueSubmission } from "./queueContracts";
import {
  restoreSteeredMessage,
  type SteerFailure,
} from "./queueRestore";

/**
 * Steer a follow-up into a running turn. The optimistic block previews the
 * message until the provider confirms it; every await revalidates the turn so
 * an edit, stop or provider switch can win before the rollback.
 */
export function steerActiveTurn(input: QueueSubmission): void {
  const { sessionId, attachments, options, current, plan } = input;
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
  const restore = (failure?: SteerFailure): void => {
    restoreSteeredMessage(input, {
      sessionId,
      queued,
      blockId: optimisticBlockId,
      failure,
    });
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
}
