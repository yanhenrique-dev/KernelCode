import type { QueuedMessage } from "../../../features/sessions/model/session";
import type { QueueSubmission } from "./queueContracts";

export type SteerFailure = { error: string } | { deferred: true };

/**
 * Undo an unconfirmed steer: drop the optimistic block and put the queued row
 * back at the head. A provider deferral only clears `turnReady`; a real
 * failure also pauses the queue and attaches its message to the row.
 */
export function restoreSteeredMessage(
  input: QueueSubmission,
  rollback: {
    sessionId: string;
    queued: QueuedMessage | undefined;
    blockId: string | undefined;
    failure?: SteerFailure;
  },
): void {
  const { sessionId, queued, blockId, failure } = rollback;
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
}
