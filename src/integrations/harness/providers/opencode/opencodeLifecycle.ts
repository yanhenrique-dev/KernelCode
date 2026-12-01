import {
  closeHarnessSse,
  killChild,
  unwatchChild,
} from "../../core/child";
import { stopOpenCodeSseSupervisor } from "./opencodeClient";
import {
  cancelledThreads,
  liveByThread,
  resumeByThread,
  stopTurnWatchdog,
  unsubmittedTurns,
} from "./opencodeLive";
import { logWarn } from "../../../../shared/lib/log";

async function teardownOpenCodeSession(
  sessionId: string,
  abortProvider: boolean,
): Promise<void> {
  cancelledThreads.delete(sessionId);
  // A pending reconnect must not open a new stream for a stopped session.
  stopOpenCodeSseSupervisor(sessionId);
  const live = liveByThread.get(sessionId);
  liveByThread.delete(sessionId);
  if (live) {
    live.muteUpdates = true;
    for (const [, pending] of live.approvals) pending.resolve("deny");
    live.approvals.clear();
    for (const [, pending] of live.questions)
      pending.resolve({ kind: "skipped" });
    live.questions.clear();
    live.activeTurn = false;
    stopTurnWatchdog(live);
    if (live.inboxGraceTimer !== undefined) {
      clearTimeout(live.inboxGraceTimer);
      live.inboxGraceTimer = undefined;
    }
    live.turnDone?.();
    live.turnDone = null;
    live.turnFailed = null;
    // Parking only drops the app's view; a turn the server started on its own
    // (a finished background command, another client) must keep running.
    if (abortProvider) {
      await live.client.abortSession(live.openCodeSessionId).catch((error) => {
        // Cleanup must still close the stream and reap the child. The stop
        // action already reports the failure to the user; keep a trace here.
        logWarn("OpenCode did not stop the session:", error);
      });
    }
    // The abort is async: a new live can subscribe while it is in flight.
    // Its stream and child belong to the new session, not to this teardown.
    if (!liveByThread.has(sessionId)) {
      await live.client.closeEvents(sessionId);
      unwatchChild(sessionId);
      await killChild(sessionId).catch(() => undefined);
    }
  } else {
    // A stream or server that ended on its own already dropped `live`, but
    // its SSE handlers still hold it until the stream is closed.
    await closeHarnessSse(sessionId).catch(() => undefined);
    if (!liveByThread.has(sessionId)) {
      unwatchChild(sessionId);
      await killChild(sessionId).catch(() => undefined);
    }
  }
}

export async function stopOpenCodeSession(sessionId: string): Promise<void> {
  await teardownOpenCodeSession(sessionId, true);
}

/** Drops the live without aborting server work (idle park). */
export async function parkOpenCodeSession(sessionId: string): Promise<void> {
  await teardownOpenCodeSession(sessionId, false);
}

/**
 * True while a background command runs, or while the stream is still moving:
 * the server starts a follow-up turn on its own when a command exits, and
 * parking in that window would freeze the transcript mid-turn.
 */
export function hasOpenCodeBackgroundWork(sessionId: string): boolean {
  const live = liveByThread.get(sessionId);
  if (!live) return false;
  return (
    live.runningShells.size > 0 || Date.now() - live.lastEventAt < 30_000
  );
}

export async function forgetOpenCodeSession(sessionId: string): Promise<void> {
  resumeByThread.delete(sessionId);
  unsubmittedTurns.delete(sessionId);
  await stopOpenCodeSession(sessionId);
}

/**
 * Reconcile every live stream after the machine wakes. A socket to a local
 * server survives suspend, so this reuses the reconnect resync instead of
 * tearing down a healthy stream; a stream that did drop reopens through its
 * supervisor.
 */
export async function resumeOpenCodeStreams(): Promise<void> {
  await Promise.allSettled(
    [...liveByThread.values()].map((live) =>
      live.client.resyncEvents(live.threadId),
    ),
  );
}
