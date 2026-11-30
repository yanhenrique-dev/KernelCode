import { isPreparingHandoff } from "./handoff";
import type { QueuedMessage, Session } from "./session";

export function queuedHead(session: Session): QueuedMessage | undefined {
  return session.queuedMessages?.[0];
}

/** Hold auto-dispatch only while the item about to send is being edited. */
export function isEditingQueuedHead(session: Session): boolean {
  const head = queuedHead(session);
  return Boolean(head && session.editingQueuedMessageId === head.id);
}

/**
 * The gates shared by every turn path: an idle queued message and an explicit
 * Steer into a running turn. Keeping them in one predicate stops the two paths
 * from drifting into different definitions of "the session can take a turn".
 */
export function canUseTurnGate(session: Session): boolean {
  return (
    !session.worktreePreparing &&
    !session.worktreeRemoved &&
    !session.usageLimit &&
    session.queueStatus !== "paused" &&
    session.queueStatus !== "resuming" &&
    !isEditingQueuedHead(session) &&
    !isPreparingHandoff(session)
  );
}
