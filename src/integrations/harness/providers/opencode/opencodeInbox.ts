import { emitPostCompactionContext } from "./opencodeCompactionContext";
import {
  asRecord,
  openCodeSessionErrorNotice,
  stringField,
} from "./opencodeProtocol";
import {
  finishActiveTurn,
  type Live,
} from "./opencodeLive";
import { contextWindowFor } from "./opencodeModels";
import {
  inboxFallbackOutcome,
  type OpenCodeV2InboxOutcome,
} from "./opencodeV2Events";
import { logDebug } from "../../../../shared/lib/log";

/**
 * A terminal event can arrive before its `session.inbox.delivered` frame (the
 * SSE path drops frames under load and the reconnect resync cannot reconstruct
 * it). Wait this long for the delivery before trusting the terminal's own
 * outcome; otherwise the turn stays latched forever with no watchdog.
 */
const INBOX_GRACE_MS = 1_500;

export function admitAwaitedInbox(
  live: Live,
  inboxID: string | undefined,
): void {
  const awaited = live.awaitedInbox;
  if (!awaited) return;
  awaited.id = inboxID;
  awaited.uncorrelated = !inboxID;
  // Fast runs can finish before the admission response. Prefer the tracked
  // result; an early uncorrelated event might belong to a previously stopped
  // run, so only use it when inbox correlation is unavailable.
  finishAwaitedInbox(
    live,
    !inboxID || !live.inbox.reportsDelivery ? awaited.early : undefined,
  );
}

/**
 * Routes v2 completion events through the awaited inbox item. Returns true
 * when the event belongs to that gate, settling the waiter only when the
 * event finished the item it waits for; earlier runs' late events are dropped.
 */
export function gateAwaitedInbox(
  live: Live,
  type: string,
  properties: Record<string, unknown>,
): boolean {
  const awaited = live.awaitedInbox;
  if (!awaited) return false;
  const terminal =
    type === "session.idle" ||
    type.startsWith("session.execution.") ||
    (type === "session.status" &&
      stringField(asRecord(properties.status), "type") === "idle");
  const compactionEnd =
    type === "session.compaction.ended" || type === "session.compaction.failed";
  if (compactionEnd) {
    live.onEvent({ type: "compaction.ended" });
    if (type === "session.compaction.ended") {
      // `emitPostCompactionContext` publishes its estimate synchronously
      // before the first await, so the update lands under this generation
      // even if the next prompt starts while the message fetch is in flight.
      void emitPostCompactionContext(
        live,
        properties,
        contextWindowFor(properties),
      ).catch((error: unknown) =>
        logDebug("opencode post-compaction context", error),
      );
    }
  }
  if (!terminal && !compactionEnd) return false;
  if (!awaited.id) {
    if (awaited.uncorrelated) {
      finishAwaitedInbox(
        live,
        inboxFallbackOutcome(type, properties, awaited.kind),
      );
    } else {
      awaited.early ??= inboxFallbackOutcome(type, properties, awaited.kind);
    }
    return true;
  }
  if (live.inbox.outcome(awaited.id)) {
    finishAwaitedInbox(live);
  } else if (!live.inbox.reportsDelivery) {
    // Servers that never report inbox delivery cannot be correlated; keep the
    // uncorrelated completion so a turn cannot wait forever.
    finishAwaitedInbox(
      live,
      inboxFallbackOutcome(type, properties, awaited.kind),
    );
  } else if (live.inboxGraceTimer === undefined) {
    // The delivery frame can be dropped by the SSE caps or lost across a
    // reconnect. Without it this terminal would be swallowed and the turn
    // would stay busy forever. Give delivery a short grace period, then trust
    // the terminal event's own outcome.
    //
    // Only a terminal that can settle this kind arms the timer: a compaction
    // terminal during a turn would arm it, consume the real execution
    // terminal inside the window and leave the turn to the stall watchdog.
    const fallback = inboxFallbackOutcome(type, properties, awaited.kind);
    if (!fallback) return true;
    const inboxID = awaited.id;
    live.inboxGraceTimer = setTimeout(() => {
      live.inboxGraceTimer = undefined;
      if (live.awaitedInbox?.id !== inboxID) return;
      if (live.inbox.outcome(inboxID)) {
        finishAwaitedInbox(live);
        return;
      }
      finishAwaitedInbox(live, fallback);
    }, INBOX_GRACE_MS);
  }
  return true;
}

export function finishAwaitedInbox(
  live: Live,
  fallback?: OpenCodeV2InboxOutcome,
): void {
  const awaited = live.awaitedInbox;
  const outcome = (awaited?.id && live.inbox.outcome(awaited.id)) || fallback;
  if (!awaited || !outcome) return;
  if (live.inboxGraceTimer !== undefined) {
    clearTimeout(live.inboxGraceTimer);
    live.inboxGraceTimer = undefined;
  }
  live.awaitedInbox = null;
  if (awaited.kind === "compaction") {
    const done = live.turnDone;
    const failed = live.turnFailed;
    live.turnDone = null;
    live.turnFailed = null;
    if (outcome.kind === "succeeded") done?.();
    else
      failed?.(
        new Error(
          outcome.kind === "failed"
            ? (openCodeSessionErrorNotice(outcome.error) ??
              "OpenCode compaction was interrupted")
            : "OpenCode compaction was interrupted",
        ),
      );
    return;
  }
  if (outcome.kind === "failed") {
    const notice = openCodeSessionErrorNotice(outcome.error);
    if (notice) live.onEvent({ type: "session.error", message: notice });
    finishActiveTurn(live);
    return;
  }
  finishActiveTurn(live, [
    { type: "message.completed" },
    { type: "reasoning.completed" },
  ]);
}
