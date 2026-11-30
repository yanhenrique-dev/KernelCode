import type { WorkspacePaneActionsState } from "./useWorkspacePaneActions";

import { useInboxAskSession } from "../hooks/useInboxAskSession";
import { useCallback } from "react";
import { bindHarnessSession } from "../../integrations/harness";
import { isLiveHarness } from "../../integrations/harness";
import { sessionWorkCwd } from "../../features/sessions/model/session";
import type { Session } from "../../features/sessions/model/session";
import { readSession } from "../../features/sessions/data/sessionStore";
import { persistFingerprint } from "../../features/sessions/data/sessionStore";

export function useWorkspaceSessionLoad(state: WorkspacePaneActionsState) {
  const {
    lastPersisted,
    loadedSessionCache,
    openingInboxSessions,
    openingSessionIds,
    refreshHistory,
    removingSessionIds,
    saveConflicts,
    sessionLoadEpochs,
    sessionLoads,
    sessionsRef,
    setInboxAskPortal,
    setSessions,
    sidebarCwd,
    stopSessionForRemoval,
  } = state;

  const loadStoredSession = useCallback(
    (sessionId: string): Promise<Session | null> => {
      const cached = loadedSessionCache.current.get(sessionId);
      if (cached) {
        // The cache owns closed sessions only. Transfer this reference into
        // live state instead of retaining a stale duplicate while it changes.
        loadedSessionCache.current.delete(sessionId);
        return Promise.resolve(cached);
      }

      const pending = sessionLoads.current.get(sessionId);
      if (pending) return pending;

      const epoch = sessionLoadEpochs.current.get(sessionId) ?? 0;
      const loading = readSession(sessionId)
        .then((loaded) => {
          if (
            !loaded ||
            removingSessionIds.current.has(sessionId) ||
            (sessionLoadEpochs.current.get(sessionId) ?? 0) !== epoch
          ) {
            return null;
          }
          // Freshly read from disk: this instance can autosave again.
          saveConflicts.current.delete(sessionId);
          return loaded;
        })
        .catch(() => null);
      sessionLoads.current.set(sessionId, loading);
      void loading.then(() => {
        if (sessionLoads.current.get(sessionId) === loading) {
          sessionLoads.current.delete(sessionId);
        }
      });
      return loading;
    },
    [],
  );

  const ensureOpenSession = useCallback(
    async (sessionId: string): Promise<Session | null> => {
      const open = sessionsRef.current.find(
        (session) => session.id === sessionId,
      );
      if (open) return open;

      openingSessionIds.current.add(sessionId);
      const restored = await loadStoredSession(sessionId);
      if (!restored || removingSessionIds.current.has(sessionId)) {
        openingSessionIds.current.delete(sessionId);
        void refreshHistory(sidebarCwd);
        return null;
      }
      loadedSessionCache.current.delete(sessionId);
      const appeared = sessionsRef.current.find(
        (session) => session.id === sessionId,
      );
      if (appeared) return appeared;
      if (
        !restored.worktreeRemoved &&
        restored.providerSessionId &&
        isLiveHarness(restored.harness)
      ) {
        bindHarnessSession(
          restored.harness,
          restored.id,
          restored.providerSessionId,
          sessionWorkCwd(restored),
          restored.providerAccountId,
          restored.blocks,
        );
      }
      lastPersisted.current.set(restored.id, persistFingerprint(restored));
      if (!sessionsRef.current.some((session) => session.id === restored.id)) {
        const next = [...sessionsRef.current, restored];
        sessionsRef.current = next;
        setSessions(next);
      }
      return restored;
    },
    [loadStoredSession, refreshHistory, sidebarCwd],
  );

  const { onAskInboxItem, onRestartInboxAsk } = useInboxAskSession({
    sessionsRef,
    openingInboxSessions,
    removingSessionIds,
    sidebarCwd,
    setSessions,
    setInboxAskPortal,
    stopSessionForRemoval,
  });

  return {
    ...state,
    loadStoredSession,
    ensureOpenSession,
    onAskInboxItem,
    onRestartInboxAsk,
  };
}


export type WorkspaceSessionLoadState = ReturnType<typeof useWorkspaceSessionLoad>;
