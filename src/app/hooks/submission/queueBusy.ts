import { trNow } from "../../model/localeNow";
import { loadFollowUpBehavior } from "../../../features/settings/model/settings";
import {
  canSteerHarness,
  isLiveHarness,
} from "../../../integrations/harness";
import {
  NOT_MATCHED,
  queuedMessage,
  type QueueAdmission,
  type QueueSubmission,
} from "./queueContracts";
import { admitNativeQueue } from "./queueNative";
import { steerActiveTurn } from "./queueSteer";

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
  if (admitNativeQueue(input)) {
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
  steerActiveTurn(input);
  return { matched: true, acceptance: true };
}
