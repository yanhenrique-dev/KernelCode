import {
  useCallback,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";

import {
  isRemoteProjectPath,
  loadRecents,
  normalizeProjectPath,
  projectRailItems,
  sameProjectPath,
} from "../../features/projects/model/recents";
import {
  rememberRemoteSession,
  remoteSessionFor,
} from "../../features/connections/model/connections";
import { switchSessionInTab } from "../../features/workspace/model/workspaceTabGroups";
import type { WorkspaceTab } from "../../features/workspace/model/layout";
import { adjacentItemId } from "../../features/workspace/model/tabKeys";
import { rememberLoadedSession } from "../../features/sessions/data/sessionCache";
import type { Session } from "../../features/sessions/model/session";
import type { LinkedSessionUpdate } from "../../features/inbox/model/linkedSessionUpdates";
import { noteProjectStep } from "../shell/projectStep";
import {
  monoForTab,
  appViewForTab,
} from "../../features/workspace/model/appViewTabs";

type Options = {
  sessionsRef: RefObject<Session[]>;
  tabsRef: RefObject<WorkspaceTab[]>;
  activeTabIdRef: RefObject<string>;
  projectCwdRef: RefObject<string>;
  monoViewIdRef: RefObject<string | null>;
  removingSessionIds: RefObject<Set<string>>;
  loadedSessionCache: RefObject<Map<string, Session>>;
  sessionLoads: RefObject<Map<string, Promise<Session | null>>>;
  activeSessionPrefetch: RefObject<Promise<Session | null> | null>;
  sessionNavigationIdsRef: RefObject<readonly string[]>;
  linkedSessionUpdatesRef: RefObject<ReadonlyMap<string, LinkedSessionUpdate>>;
  settingsOpen: boolean;
  searchViewOpen: boolean;
  inboxViewOpen: boolean;
  notesViewOpen: boolean;
  automationsViewOpen: boolean;
  loadStoredSession: (sessionId: string) => Promise<Session | null>;
  ensureOpenSession: (sessionId: string) => Promise<Session | null>;
  onSelectHistorySession: (sessionId: string) => Promise<unknown>;
  onSelectRemoteSession: (project: string, remoteSessionId: string) => void;
  onSelectProject: (path: string) => void;
  onOpenMono: (monoId: string) => Promise<void>;
  onOpenSearch: () => void;
  onOpenInbox: () => void;
  onOpenNotes: () => void;
  onOpenAutomations: () => void;
  activateTab: (id: string) => void;
  revealLinkedSessionUpdate: (
    sessionId: string,
    update: LinkedSessionUpdate,
  ) => void;
  onCloseSettings: () => void;
  closeMonoView: () => void;
  closeAllViews: () => void;
  onVisitBack: () => void;
  onVisitForward: () => void;
  setSearchViewOpen: Dispatch<SetStateAction<boolean>>;
  setInboxViewOpen: Dispatch<SetStateAction<boolean>>;
  setNotesViewOpen: Dispatch<SetStateAction<boolean>>;
  setAutomationsViewOpen: Dispatch<SetStateAction<boolean>>;
  setSettingsOpen: Dispatch<SetStateAction<boolean>>;
  setTabs: Dispatch<SetStateAction<WorkspaceTab[]>>;
  setComposerFocused: Dispatch<SetStateAction<boolean>>;
};

/**
 * History/menu navigation: hover prefetch, the session and project rows that
 * the global shortcuts step through, and the title bar's back/forward edges.
 */
export function useNavigationMenuActions({
  sessionsRef,
  tabsRef,
  activeTabIdRef,
  projectCwdRef,
  monoViewIdRef,
  removingSessionIds,
  loadedSessionCache,
  sessionLoads,
  activeSessionPrefetch,
  sessionNavigationIdsRef,
  linkedSessionUpdatesRef,
  settingsOpen,
  searchViewOpen,
  inboxViewOpen,
  notesViewOpen,
  automationsViewOpen,
  loadStoredSession,
  ensureOpenSession,
  onSelectHistorySession,
  onSelectRemoteSession,
  onSelectProject,
  onOpenMono,
  onOpenSearch,
  onOpenInbox,
  onOpenNotes,
  onOpenAutomations,
  activateTab,
  revealLinkedSessionUpdate,
  onCloseSettings,
  closeMonoView,
  closeAllViews,
  onVisitBack,
  onVisitForward,
  setSearchViewOpen,
  setInboxViewOpen,
  setNotesViewOpen,
  setAutomationsViewOpen,
  setSettingsOpen,
  setTabs,
  setComposerFocused,
}: Options) {
  const onPrefetchHistorySession = useCallback(
    (sessionId: string) => {
      if (
        removingSessionIds.current.has(sessionId) ||
        sessionsRef.current.some((session) => session.id === sessionId) ||
        loadedSessionCache.current.has(sessionId) ||
        sessionLoads.current.has(sessionId) ||
        activeSessionPrefetch.current
      ) {
        return;
      }
      const loading = loadStoredSession(sessionId);
      activeSessionPrefetch.current = loading;
      void loading.then((loaded) => {
        if (
          loaded &&
          !removingSessionIds.current.has(sessionId) &&
          !sessionsRef.current.some((session) => session.id === sessionId)
        ) {
          rememberLoadedSession(loadedSessionCache.current, loaded);
        }
        if (activeSessionPrefetch.current === loading) {
          activeSessionPrefetch.current = null;
        }
      });
    },
    [
      activeSessionPrefetch,
      loadStoredSession,
      loadedSessionCache,
      removingSessionIds,
      sessionLoads,
      sessionsRef,
    ],
  );

  const onSessionNavigationOrder = useCallback(
    (ids: readonly string[]) => {
      sessionNavigationIdsRef.current = ids;
    },
    [sessionNavigationIdsRef],
  );

  const onNavigateSessionList = useCallback(
    (delta: number, inCurrentTab = false) => {
      const activeWorkspace = tabsRef.current.find(
        (entry) => entry.id === activeTabIdRef.current,
      );
      if (!activeWorkspace || activeWorkspace.diffFocused) return;
      const current = sessionsRef.current.find(
        (session) => session.id === activeWorkspace.focusedId,
      );
      if (!current) return;
      const remoteProject = isRemoteProjectPath(current.cwd);
      const navigationId = remoteProject
        ? remoteSessionFor(current.id)
        : current.id;
      if (!navigationId) return;

      const next = adjacentItemId(
        sessionNavigationIdsRef.current,
        navigationId,
        delta,
      );
      if (!next || next === navigationId) return;
      if (remoteProject) {
        if (inCurrentTab) {
          rememberRemoteSession(current.id, next);
          setComposerFocused(true);
        } else {
          onSelectRemoteSession(current.cwd, next);
        }
        return;
      }
      // Stepping gives no hover to warm the transcript, so load the one a
      // further step away once this switch has its own session.
      const prefetchAhead = () => {
        const ahead = adjacentItemId(
          sessionNavigationIdsRef.current,
          next,
          delta,
        );
        if (ahead && ahead !== current.id) onPrefetchHistorySession(ahead);
      };
      if (!inCurrentTab) {
        void onSelectHistorySession(next).then(prefetchAhead);
        return;
      }
      const activeTabId = activeWorkspace.id;
      const focusedId = current.id;
      void ensureOpenSession(next).then((session) => {
        prefetchAhead();
        if (!session || session.inboxAsk) return;
        if (activeTabIdRef.current !== activeTabId) return;
        const currentTab = tabsRef.current.find(
          (tab) => tab.id === activeTabId,
        );
        if (currentTab?.focusedId !== focusedId) return;
        setTabs(
          (prev) =>
            switchSessionInTab(prev, activeTabId, focusedId, next) ?? prev,
        );
        setComposerFocused(true);
        const linkedUpdate = linkedSessionUpdatesRef.current.get(next);
        if (linkedUpdate) revealLinkedSessionUpdate(next, linkedUpdate);
      });
    },
    [
      activeTabIdRef,
      ensureOpenSession,
      linkedSessionUpdatesRef,
      onPrefetchHistorySession,
      onSelectHistorySession,
      onSelectRemoteSession,
      revealLinkedSessionUpdate,
      sessionNavigationIdsRef,
      sessionsRef,
      setComposerFocused,
      setTabs,
      tabsRef,
    ],
  );

  const onNavigateProjectList = useCallback(
    (delta: number) => {
      const current = normalizeProjectPath(projectCwdRef.current);
      const ids = projectRailItems(loadRecents(), current).map(
        (project) => project.path,
      );
      const next = adjacentItemId(ids, current, delta);
      if (!next || sameProjectPath(next, current)) return;
      noteProjectStep(next, delta);
      onSelectProject(next);
    },
    [onSelectProject, projectCwdRef],
  );

  const onRailBack = useCallback(() => {
    if (settingsOpen) {
      onCloseSettings();
      return;
    }
    if (searchViewOpen) {
      setSearchViewOpen(false);
      return;
    }
    if (inboxViewOpen) {
      setInboxViewOpen(false);
      return;
    }
    if (notesViewOpen) {
      setNotesViewOpen(false);
      return;
    }
    if (automationsViewOpen) {
      setAutomationsViewOpen(false);
      return;
    }
    if (monoViewIdRef.current) {
      closeMonoView();
      setComposerFocused(true);
      return;
    }
    onVisitBack();
  }, [
    automationsViewOpen,
    closeMonoView,
    inboxViewOpen,
    monoViewIdRef,
    notesViewOpen,
    onCloseSettings,
    onVisitBack,
    searchViewOpen,
    setAutomationsViewOpen,
    setComposerFocused,
    setInboxViewOpen,
    setNotesViewOpen,
    setSearchViewOpen,
    settingsOpen,
  ]);

  const onRailForward = useCallback(() => {
    closeAllViews();
    onVisitForward();
  }, [closeAllViews, onVisitForward]);

  const onSelectTitleTab = useCallback(
    (id: string) => {
      const monoId = monoForTab(id);
      if (monoId) {
        void onOpenMono(monoId);
        return;
      }
      const view = appViewForTab(id);
      if (view) {
        const open = {
          search: onOpenSearch,
          inbox: onOpenInbox,
          notes: onOpenNotes,
          automations: onOpenAutomations,
        };
        open[view]();
        return;
      }
      setSearchViewOpen(false);
      setSettingsOpen(false);
      setInboxViewOpen(false);
      setNotesViewOpen(false);
      setAutomationsViewOpen(false);
      activateTab(id);
    },
    [
      activateTab,
      onOpenAutomations,
      onOpenInbox,
      onOpenMono,
      onOpenNotes,
      onOpenSearch,
      setAutomationsViewOpen,
      setInboxViewOpen,
      setNotesViewOpen,
      setSearchViewOpen,
      setSettingsOpen,
    ],
  );

  return {
    onPrefetchHistorySession,
    onSessionNavigationOrder,
    onNavigateSessionList,
    onNavigateProjectList,
    onRailBack,
    onRailForward,
    onSelectTitleTab,
  };
}
