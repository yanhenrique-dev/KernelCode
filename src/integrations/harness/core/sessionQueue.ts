/**
 * Per-session ordering lanes. A turn and a steer have different barriers: a
 * running turn must stay steerable while other provider-state work is queued.
 */

const sessionOperationTails = new Map<string, Promise<void>>();
const sessionSteerTails = new Map<string, Promise<void>>();
export const activeTurnSessions = new Set<string>();

/** Keep the newest tail in `tails` until it settles, without evicting a newer one. */
function trackOperationTail(
  tails: Map<string, Promise<void>>,
  sessionId: string,
  current: Promise<unknown>,
): void {
  const settled = current.then(
    () => undefined,
    () => undefined,
  );
  tails.set(sessionId, settled);
  void settled.then(() => {
    if (tails.get(sessionId) === settled) tails.delete(sessionId);
  });
}

export function queueSessionOperation<T>(
  sessionId: string,
  operation: () => Promise<T>,
): Promise<T> {
  const previous = sessionOperationTails.get(sessionId) ?? Promise.resolve();
  const current = previous.catch(() => undefined).then(operation);
  trackOperationTail(sessionOperationTails, sessionId, current);
  return current;
}

export function queueSteerOperation<T>(
  sessionId: string,
  operation: () => Promise<T>,
): Promise<T> {
  const previousSteer = sessionSteerTails.get(sessionId) ?? Promise.resolve();
  // A live turn must remain steerable while its long-running send is pending.
  // Other provider-state operations still form a barrier for the steer.
  const barrier = activeTurnSessions.has(sessionId)
    ? Promise.resolve()
    : (sessionOperationTails.get(sessionId) ?? Promise.resolve());
  const current = Promise.all([
    previousSteer.catch(() => undefined),
    barrier.catch(() => undefined),
  ]).then(operation);
  trackOperationTail(sessionSteerTails, sessionId, current);
  return current;
}

/** Whether a provider-state operation for this session is still settling. */
export function hasPendingSessionOperation(sessionId: string): boolean {
  return sessionOperationTails.has(sessionId);
}
