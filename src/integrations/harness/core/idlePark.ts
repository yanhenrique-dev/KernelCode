import type { HarnessId } from "../../../features/sessions/model/session";
import { getHarness } from "./harnessAdapter";
import { hasPendingSessionOperation } from "./sessionQueue";

/**
 * Idle parking: a settled child is kept warm for follow-ups, then parked. The
 * policy, timers and limit enforcement live together so they cannot drift.
 *
 * After a turn settles, keep the child warm for follow-ups, then park it.
 * Resume state stays, so the next prompt respawns instead of starting over.
 */
export const HARNESS_IDLE_PARK_MS = 3 * 60_000;

/**
 * Each warm child is a CLI process of a few hundred MB, plus its MCP servers.
 * Past `limit` idle ones, the least recently settled is parked early, never
 * one `keep` claims (the conversation on screen) unless the limit is zero.
 * Running turns are not idle, so they never count.
 */
export type HarnessIdleParkPolicy = {
  limit: () => number;
  keep: (sessionId: string) => boolean;
};

let idleParkPolicy: HarnessIdleParkPolicy = {
  limit: () => Number.POSITIVE_INFINITY,
  keep: () => false,
};
let idleLimitCheck: ReturnType<typeof setTimeout> | undefined;

/** Map order is settle order: the first entry has been idle longest. */
const idleParkTimers = new Map<
  string,
  { harness: HarnessId; timer: ReturnType<typeof setTimeout> }
>();

export function cancelIdlePark(sessionId: string): void {
  const idle = idleParkTimers.get(sessionId);
  if (idle) clearTimeout(idle.timer);
  idleParkTimers.delete(sessionId);
}

/** While a background command runs, re-check instead of parking. */
export const IDLE_PARK_RETRY_MS = 60_000;

export function scheduleIdlePark(harness: HarnessId, sessionId: string): void {
  cancelIdlePark(sessionId);
  setParkTimer(harness, sessionId, HARNESS_IDLE_PARK_MS);
  // Checked once the settling operation has left the queue, so a session
  // with a follow-up already queued is told apart from the one finishing.
  if (idleLimitCheck === undefined) {
    idleLimitCheck = setTimeout(enforceHarnessIdleLimit, 0);
  }
}

export function configureHarnessIdlePark(policy: HarnessIdleParkPolicy): void {
  idleParkPolicy = policy;
}

function setParkTimer(
  harness: HarnessId,
  sessionId: string,
  delay: number,
): void {
  idleParkTimers.set(sessionId, {
    harness,
    timer: setTimeout(() => {
      idleParkTimers.delete(sessionId);
      const adapter = getHarness(harness);
      if (adapter?.hasBackgroundWork?.(sessionId)) {
        setParkTimer(harness, sessionId, IDLE_PARK_RETRY_MS);
        return;
      }
      void parkHarnessSession(harness, sessionId);
    }, delay),
  });
}

/** Idle park: drop the live without aborting work the server owns. */
export async function parkHarnessSession(
  harness: HarnessId,
  sessionId: string,
): Promise<void> {
  cancelIdlePark(sessionId);
  const adapter = getHarness(harness);
  if (!adapter?.live) return;
  await (adapter.parkSession ?? adapter.stopSession)(sessionId);
}

/** Park the longest-idle children past the limit; also run when it drops. */
export function enforceHarnessIdleLimit(): void {
  clearTimeout(idleLimitCheck);
  idleLimitCheck = undefined;
  const limit = Math.max(0, idleParkPolicy.limit());
  let excess = idleParkTimers.size - limit;
  for (const [sessionId, { harness }] of [...idleParkTimers]) {
    if (excess <= 0) return;
    if (hasPendingSessionOperation(sessionId)) continue;
    if (limit > 0 && idleParkPolicy.keep(sessionId)) continue;
    if (getHarness(harness)?.hasBackgroundWork?.(sessionId)) continue;
    excess -= 1;
    void parkHarnessSession(harness, sessionId);
  }
}

/** Test seam. */
export function resetHarnessIdlePark(): void {
  for (const { timer } of idleParkTimers.values()) clearTimeout(timer);
  idleParkTimers.clear();
  clearTimeout(idleLimitCheck);
  idleLimitCheck = undefined;
  idleParkPolicy = {
    limit: () => Number.POSITIVE_INFINITY,
    keep: () => false,
  };
}
