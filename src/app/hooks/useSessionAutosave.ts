import { useCallback, useEffect } from "react";
import { logError } from "../../shared/lib/log";
import { trNow } from "../model/localeNow";
import { lastUserBlockId } from "../model/titleTabFacts";
import { mergeProjectHistorySummary } from "../../features/sessions/data/sessionHistory";
import {
  persistFingerprint,
  shouldPersistSession,
  upsertSession,
} from "../../features/sessions/data/sessionStore";
import type { Session } from "../../features/sessions/model/session";
import type { SessionSummary } from "../../features/sessions/data/sessionStore";
import type { WorkspaceTab } from "../../features/workspace/model/layout";
import { openSessionIds } from "../../features/workspace/model/layout";
import { message } from "../../platform/tauri/dialogs";

type SessionState = {
  snapshot(): Session[];
  observe(listener: () => void): () => void;
};

type Options = {
  sessionState: SessionState;
  tabsRef: { current: WorkspaceTab[] };
  sidebarCwdRef: { current: string };
  setHistory: (update: (current: SessionSummary[]) => SessionSummary[]) => void;
  refs: {
    lastPersisted: { current: Map<string, string> };
    lastPersistedUserBlock: { current: Map<string, string> };
    lastBoundProvider: { current: Map<string, string> };
    saveConflicts: { current: Set<string> };
    saveFailures: { current: Set<string> };
    observedSessions: { current: Map<string, Session> };
    pendingPersist: { current: Map<string, Session> };
    removingSessionIds: { current: Set<string> };
    switchingWorktrees: { current: Map<string, string> };
  };
};

/** Autosave of session edits, conflict warnings and cross-window sync. */
export function useSessionAutosave({
  sessionState,
  tabsRef,
  sidebarCwdRef,
  setHistory,
  refs,
}: Options) {
  const {
    lastPersisted,
    lastPersistedUserBlock,
    lastBoundProvider,
    saveConflicts,
    saveFailures,
    observedSessions,
    pendingPersist,
    removingSessionIds,
    switchingWorktrees,
  } = refs;

  const persistSession = useCallback((session: Session | undefined) => {
    if (
      !session ||
      !shouldPersistSession(session) ||
      removingSessionIds.current.has(session.id) ||
      switchingWorktrees.current.has(session.id) ||
      // A rejected optimistic write must keep rejecting until the newer
      // transcript is reloaded; retrying would just repeat the conflict.
      saveConflicts.current.has(session.id)
    )
      return;
    const fingerprint = persistFingerprint(session);
    // Leaving a session flushes it. An unchanged one would still rewrite and
    // re-diff its whole transcript under the store lock, stalling the next load.
    if (lastPersisted.current.get(session.id) === fingerprint) return;
    void upsertSession(session)
      .then((summary) => {
        if (!summary) return;
        saveConflicts.current.delete(session.id);
        saveFailures.current.delete(session.id);
        lastPersisted.current.set(session.id, fingerprint);
        if (summary.cwd === sidebarCwdRef.current) {
          setHistory((current) => mergeProjectHistorySummary(current, summary));
        }
      })
      .catch((error: unknown) => {
        const detail = error instanceof Error ? error.message : String(error);
        if (!/(?:changed|deleted) in another window/i.test(detail)) {
          // Not a conflict: the write itself failed (disk full, permissions,
          // a payload the store refused). The transcript on disk is now behind
          // the one in memory, so say it once instead of retrying in silence.
          logError("session autosave failed", session.id, detail);
          if (!saveFailures.current.has(session.id)) {
            saveFailures.current.add(session.id);
            void message(trNow("app.session_save_failed"), {
              title: "KernelCode",
              kind: "warning",
            });
          }
          return;
        }
        if (!saveConflicts.current.has(session.id)) {
          saveConflicts.current.add(session.id);
          // The newer transcript is the source of truth now. Tell the user
          // instead of autosaving over it or failing invisibly forever.
          void message(trNow("app.session_save_conflict"), {
            title: "KernelCode",
            kind: "warning",
          });
        }
      });
  }, [lastPersisted, removingSessionIds, saveConflicts, saveFailures, setHistory, sidebarCwdRef, switchingWorktrees]);

  useEffect(() => {
    let timer: number | undefined;
    const observe = () => {
      const sessions = sessionState.snapshot();
      const liveIds = new Set(sessions.map((session) => session.id));
      const visibleIds = openSessionIds(tabsRef.current);
      for (const session of sessions) {
        if (
          removingSessionIds.current.has(session.id) ||
          switchingWorktrees.current.has(session.id)
        )
          continue;
        const previouslyObserved = observedSessions.current.get(session.id);
        if (previouslyObserved === session) continue;
        observedSessions.current.set(session.id, session);
        const queueChanged =
          previouslyObserved?.queuedMessages !== session.queuedMessages ||
          previouslyObserved?.queueStatus !== session.queueStatus;
        const parked = !visibleIds.has(session.id);
        const newlyBound =
          !!session.providerSessionId &&
          lastBoundProvider.current.get(session.id) !==
            session.providerSessionId;
        const lastUserId = lastUserBlockId(session);
        const newUserTurn =
          !!lastUserId &&
          lastPersistedUserBlock.current.get(session.id) !== lastUserId;
        if (newlyBound && session.providerSessionId) {
          lastBoundProvider.current.set(session.id, session.providerSessionId);
        }
        if (newUserTurn && lastUserId) {
          lastPersistedUserBlock.current.set(session.id, lastUserId);
        }
        if (
          (newlyBound || newUserTurn || queueChanged) &&
          shouldPersistSession(session)
        ) {
          persistSession(session);
        }
        if (
          shouldPersistSession(session) &&
          (!session.busy ||
            parked ||
            newlyBound ||
            newUserTurn ||
            !lastPersisted.current.has(session.id))
        ) {
          pendingPersist.current.set(session.id, session);
        }
      }
      for (const sessionId of observedSessions.current.keys()) {
        if (liveIds.has(sessionId)) continue;
        observedSessions.current.delete(sessionId);
        pendingPersist.current.delete(sessionId);
      }
      if (pendingPersist.current.size === 0) return;

      if (timer !== undefined) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const dirty = [...pendingPersist.current.values()];
        pendingPersist.current.clear();
        void Promise.all(
          dirty.map(async (session) => {
            if (
              removingSessionIds.current.has(session.id) ||
              switchingWorktrees.current.has(session.id)
            )
              return;
            const fingerprint = persistFingerprint(session);
            if (lastPersisted.current.get(session.id) === fingerprint) return;
            const summary = await upsertSession(session).catch(() => null);
            if (!summary) return;
            lastPersisted.current.set(session.id, fingerprint);
            if (summary.cwd === sidebarCwdRef.current) {
              setHistory((current) =>
                mergeProjectHistorySummary(current, summary),
              );
            }
          }),
        );
      }, 650);
    };
    observe();
    const unsubscribe = sessionState.observe(observe);
    return () => {
      unsubscribe();
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [
    lastBoundProvider,
    lastPersisted,
    lastPersistedUserBlock,
    observedSessions,
    pendingPersist,
    persistSession,
    removingSessionIds,
    sessionState,
    setHistory,
    sidebarCwdRef,
    switchingWorktrees,
    tabsRef,
  ]);

  return { persistSession };
}
