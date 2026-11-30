import type { WorkspaceUsageState } from "./useWorkspaceUsage";

import { useSessionAutosave } from "../hooks/useSessionAutosave";
import { isPrimaryWindow } from "../overlays/useWindowCloseGuard";
import { useIdleSessionDetach } from "../hooks/useIdleSessionDetach";
import { invokeCommand } from "../../platform/tauri/commands";
import { useCallback } from "react";
import { useEffect } from "react";
import { useRef } from "react";
import { prefetchProjectFiles } from "../../features/files/model/fileIndex";
import { isolateTerminalPanes } from "../../features/workspace/model/layout";
import { applyHarnessEvent } from "../../integrations/harness";
import { readOpenCodeSessionContext } from "../../integrations/harness";
import { lastProjectPath } from "../../features/projects/model/recents";
import { looksLikeProject } from "../../features/projects/model/recents";
import { normalizeProjectPath } from "../../features/projects/model/recents";
import { rememberProject } from "../../features/projects/model/recents";
import { sessionWorkCwd } from "../../features/sessions/model/session";
import { listLinkedSessions } from "../../features/sessions/data/sessionStore";
import { listSessionsByProject } from "../../features/sessions/data/sessionStore";
import { replaceInFlightSessions } from "../../features/sessions/data/sessionStore";
import { saveWorkspaceSnapshot } from "../../features/sessions/data/sessionStore";
import { replaceProjectHistory } from "../../features/sessions/data/sessionHistory";
import { inFlightRefs } from "../../features/sessions/model/inFlight";
import { inFlightSnapshotKey } from "../../features/sessions/model/inFlight";
import { shouldWriteInFlightSnapshot } from "../../features/sessions/model/inFlight";
import { reconcileProjectReturn } from "../../features/projects/model/projectReturn";
import { collectWorkspaceSnapshot } from "../../features/workspace/model/workspaceSnapshot";
import { workspaceSnapshotKey } from "../../features/workspace/model/workspaceSnapshot";

export function useWorkspacePersistence(state: WorkspaceUsageState) {
  const {
    activeTabId,
    gitCwd,
    inFlightSyncKey,
    inboxViewOpen,
    keepWorkspaceTab,
    lastBoundProvider,
    lastDockSide,
    lastPersisted,
    lastPersistedUserBlock,
    liveAgentsEnabled,
    loadedProjectsRef,
    loadedSessionCache,
    observedSessions,
    openingSessionIds,
    orchestrationRuns,
    pendingPersist,
    projectCwd,
    projectReturnRef,
    projectTerminals,
    projectWorktree,
    removingSessionIds,
    saveConflicts,
    saveFailures,
    sawInFlight,
    sessionState,
    sessions,
    sessionsRef,
    setHistory,
    setHistoryErrorCwd,
    setLoadedProjects,
    setProjectCwd,
    setRecents,
    setSessions,
    setStoredLinkedSessions,
    setTabs,
    sidebarCwd,
    sidebarCwdRef,
    skipForgetSessionIds,
    switchingWorktrees,
    tabs,
    tabsRef,
    unseenFinishedIds,
    windowTransfer,
    workspaceNavigation,
    workspaceSyncKey,
  } = state;

  const refreshHistory = useCallback(async (cwd: string) => {
    if (!cwd || cwd === "~") return;
    // `history` holds every visited project's rows and the sidebar filters it
    // by cwd, so a project loaded once paints from cache on the way back and
    // revalidates quietly underneath the cards already on screen. Whether the
    // first load is still pending is derived from `loadedProjects`, not
    // tracked here — a status set from this effect lands a render too late to
    // suppress the empty state.
    const key = normalizeProjectPath(cwd);
    setHistoryErrorCwd((prev) => (prev === key ? null : prev));
    try {
      const rows = await listSessionsByProject(cwd);
      if (cwd !== sidebarCwdRef.current) return;
      setHistory((current) => replaceProjectHistory(current, cwd, rows));
      setLoadedProjects((prev) =>
        prev.has(key) ? prev : new Set(prev).add(key),
      );
    } catch {
      if (cwd !== sidebarCwdRef.current) return;
      // A failed revalidate keeps the cached cards rather than replacing a
      // good list with an error.
      if (!loadedProjectsRef.current.has(key)) setHistoryErrorCwd(key);
    }
  }, []);

  const refreshSidebar = useCallback(() => {
    void refreshHistory(sidebarCwd);
  }, [refreshHistory, sidebarCwd]);

  useEffect(() => {
    void refreshHistory(sidebarCwd);
  }, [sidebarCwd, refreshHistory]);

  useEffect(() => {
    if (!inboxViewOpen) return;
    let cancelled = false;
    void listLinkedSessions()
      .then((rows) => {
        if (!cancelled) setStoredLinkedSessions(rows);
      })
      .catch(() => {
        // Already-loaded and live sessions still provide a useful fallback.
      });
    return () => {
      cancelled = true;
    };
  }, [inboxViewOpen]);

  useEffect(() => {
    prefetchProjectFiles(gitCwd);
  }, [gitCwd]);

  const { persistSession } = useSessionAutosave({
    sessionState,
    tabsRef,
    sidebarCwdRef,
    setHistory,
    refs: {
      lastPersisted,
      lastPersistedUserBlock,
      lastBoundProvider,
      saveConflicts,
      saveFailures,
      observedSessions,
      pendingPersist,
      removingSessionIds,
      switchingWorktrees,
    },
  });

  /** Sessions whose persisted context split was already requested once. */
  const contextHydrationTried = useRef(new Set<string>());

  // A session saved before prompt/cache/generation existed can recover the
  // split from the provider's last assistant step. Without this the popover
  // would stay on the old two-line reading until the next turn.
  useEffect(() => {
    for (const session of sessions) {
      if (
        session.harness !== "opencode" ||
        !session.providerSessionId ||
        session.busy ||
        session.worktreeRemoved ||
        session.context?.prompt !== undefined ||
        contextHydrationTried.current.has(session.id)
      ) {
        continue;
      }
      contextHydrationTried.current.add(session.id);
      void readOpenCodeSessionContext({
        cwd: sessionWorkCwd(session),
        providerSessionId: session.providerSessionId,
      })
        .then((context) => {
          if (!context) return;
          const current = sessionsRef.current.find(
            (entry) => entry.id === session.id,
          );
          if (
            !current ||
            current.context?.prompt !== undefined ||
            current.worktreeRemoved
          ) {
            return;
          }
          const next = sessionsRef.current.map((entry) =>
            entry.id === session.id
              ? applyHarnessEvent(entry, { type: "context", ...context })
              : entry,
          );
          sessionsRef.current = next;
          setSessions(next);
        })
        .catch(() => undefined);
    }
  }, [sessions, sessionsRef, setSessions]);

  useEffect(() => {
    const refs = inFlightRefs(sessions, tabs);
    if (refs.length > 0) sawInFlight.current = true;
    const key = inFlightSnapshotKey(refs);
    if (
      !shouldWriteInFlightSnapshot(
        key,
        refs,
        inFlightSyncKey.current,
        sawInFlight.current,
      )
    ) {
      return;
    }
    inFlightSyncKey.current = key;
    void replaceInFlightSessions(refs).catch(() => undefined);
  }, [sessions, tabs]);

  useEffect(() => {
    if (windowTransfer || !isPrimaryWindow()) return;
    const snapshot = collectWorkspaceSnapshot(
      tabs,
      sessions,
      activeTabId,
      projectCwd,
      reconcileProjectReturn({
        memory: projectReturnRef.current,
        tabs,
        sessions,
        activeTabId,
      }),
      projectTerminals,
      lastDockSide ?? undefined,
      keepWorkspaceTab,
    );
    const key = workspaceSnapshotKey(snapshot);
    if (workspaceSyncKey.current === key) return;
    // Mark the key only when the debounce fires. If a streaming batch
    // re-runs this effect first, the cleanup cancels the timer but the old
    // key is still unmarked, so the next run schedules the same write again.
    const timer = window.setTimeout(() => {
      workspaceSyncKey.current = key;
      void saveWorkspaceSnapshot(snapshot).catch(() => {
        // Let a later observation retry after a failed write.
        workspaceSyncKey.current = "";
      });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [
    tabs,
    sessions,
    activeTabId,
    projectCwd,
    projectTerminals,
    lastDockSide,
    windowTransfer,
    keepWorkspaceTab,
    projectWorktree?.path,
    workspaceNavigation.revision,
  ]);

  useEffect(() => {
    if (lastProjectPath()) return;
    void invokeCommand("default_cwd")
      .then((cwd) => {
        if (!looksLikeProject(cwd)) return;
        setProjectCwd(cwd);
        setRecents((prev) => (prev.length > 0 ? prev : rememberProject(cwd)));
        setSessions((prev) =>
          prev.map((s) => (s.cwd === "~" ? { ...s, cwd } : s)),
        );
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    setTabs((prev) => {
      let changed = false;
      const next = prev.map((tab) => {
        const isolated = isolateTerminalPanes(tab);
        if (isolated !== tab) changed = true;
        return isolated;
      });
      return changed ? next : prev;
    });
  }, [tabs]);

  // Tabs are views. Hidden idle sessions drop their child. A visible session
  // keeps its child for a few minutes after a turn so follow-ups stay instant,
  // then parks it and resumes on the next prompt.
  useIdleSessionDetach({
    sessions,
    sessionsRef,
    tabs,
    tabsRef,
    orchestrationRuns,
    liveAgentsEnabled,
    unseenFinishedIds,
    openingSessionIds,
    loadedSessionCache,
    skipForgetSessionIds,
    persistSession,
    setSessions,
  });

  return {
    ...state,
    refreshHistory,
    refreshSidebar,
    persistSession,
  };
}


export type WorkspacePersistenceState = ReturnType<typeof useWorkspacePersistence>;
