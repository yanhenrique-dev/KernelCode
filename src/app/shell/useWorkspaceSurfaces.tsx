import type { WorkspaceChromeState } from "./useWorkspaceChromeState";

import { useProviderSessionSync } from "../hooks/useProviderSessionSync";
import { useEditorNavigation } from "../hooks/useEditorNavigation";
import { useFilePicker } from "../hooks/useFilePicker";
import { useFileEditorStatus } from "../hooks/useFileEditorStatus";
import { commitTabSwitch } from "../model/navigationPerformance";
import { useCallback } from "react";
import { useEffect } from "react";
import { useLayoutEffect } from "react";
import { useMemo } from "react";
import { useRef } from "react";
import { useState } from "react";
import { appViewTabId } from "../../features/workspace/model/appViewTabs";
import { monoTabId } from "../../features/workspace/model/appViewTabs";
import { reconcileTitleTabOrder } from "../../features/workspace/model/appViewTabs";
import { useWorktreeFocus } from "../../features/source-control/model/worktreeFocus";
import { leafIds } from "../../features/workspace/model/layout";
import type { WorkspaceTab } from "../../features/workspace/model/layout";
import { isRemoteProjectPath } from "../../features/projects/model/recents";
import { normalizeProjectPath } from "../../features/projects/model/recents";
import { sameProjectPath } from "../../features/projects/model/recents";
import { workspaceTabCwd } from "../../features/workspace/model/workspaceTabGroups";
import { workspaceTabWorktree } from "../../features/workspace/model/workspaceTabGroups";
import { newDefaultSession } from "../../features/sessions/model/session";
import type { Session } from "../../features/sessions/model/session";
import type { SessionSummary } from "../../features/sessions/data/sessionStore";
import { findMono } from "../../features/monos/model/mono";
import { detachMonoTabs } from "../../features/monos/model/monoWorkspace";
import type { SettingsAnchor } from "../../features/settings/ui/SettingsView";
import { REMOTE_HISTORY_UPDATED } from "./workspaceModelBridge";
import type { LinkedSessionUpdate } from "../../features/inbox/model/linkedSessionUpdates";
import { loadSettingsSection } from "../../features/settings/model/settings";
import type { SettingsSectionId } from "../../features/settings/model/settings";

export function useWorkspaceSurfaces(state: WorkspaceChromeState) {
  const {
    activeTabId,
    bootHistory,
    bootHistoryCwd,
    closeMonoView,
    insetLayout,
    monoViewIdRef,
    monosEnabled,
    monosSnap,
    openAppViews,
    openMonoTabs,
    projectCwd,
    projectTerminalFocused,
    projectTerminals,
    sessions,
    sessionsRef,
    setActiveTabIdState,
    setMonoViewId,
    setSessions,
    setTabs,
    setTitleTabOrder,
    tabs,
    windowTransfer,
  } = state;

  const shownMonoTabs = useMemo(
    () =>
      insetLayout && monosEnabled
        ? openMonoTabs.filter((monoId) => findMono(monoId))
        : [],
    // The roster is read through its snapshot.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [insetLayout, monosEnabled, openMonoTabs, monosSnap],
  );
  useLayoutEffect(() => {
    if (!insetLayout) return;
    setTitleTabOrder((order) =>
      reconcileTitleTabOrder(order, [
        ...tabs.map((tab) => tab.id),
        ...openAppViews.map(appViewTabId),
        ...shownMonoTabs.map(monoTabId),
      ]),
    );
  }, [insetLayout, tabs, openAppViews, shownMonoTabs]);
  /** A Mono hides the terminal, so reaching for one leaves it. */
  const leaveCoveringMono = useCallback(() => {
    if (monoViewIdRef.current) closeMonoView();
  }, [closeMonoView]);
  const [settingsSection, setSettingsSection] =
    useState<SettingsSectionId>(loadSettingsSection);
  const [settingsAnchor, setSettingsAnchor] = useState<SettingsAnchor | null>(
    null,
  );
  const [notificationProjectPath, setNotificationProjectPath] = useState<
    string | null
  >(null);
  const [notificationSettingsRequest, setNotificationSettingsRequest] =
    useState(0);
  const { editorNavigation, requestEditorNavigation } = useEditorNavigation();
  const {
    open: filePickerOpen,
    openRef: filePickerOpenRef,
    initialQuery: filePickerInitialQuery,
    resetToken: filePickerResetToken,
    openFilePicker,
    closeFilePicker,
  } = useFilePicker();
  const {
    dirtyFiles,
    setDirtyFiles,
    dirtyFilesRef,
    fileErrorCounts,
    setFileErrorCounts,
  } = useFileEditorStatus(windowTransfer?.dirtyFileIds);
  const [history, setHistory] = useState<SessionSummary[]>(() => bootHistory);
  const {
    purgeProviderSession,
    purgeProviderSessionQuietly,
    archiveProviderSessionQuietly,
  } = useProviderSessionSync({ sessionsRef, history });
  const [, refreshRemoteTabTitles] = useState(0);
  useEffect(() => {
    const updated = () => refreshRemoteTabTitles((value) => value + 1);
    window.addEventListener(REMOTE_HISTORY_UPDATED, updated);
    return () => window.removeEventListener(REMOTE_HISTORY_UPDATED, updated);
  }, []);
  const [storedLinkedSessions, setStoredLinkedSessions] = useState<
    SessionSummary[]
  >(() => bootHistory.filter((session) => session.linkedWorkItem));
  /**
   * Projects whose rows are already in `history`. This has to be state, not a
   * ref: `sidebarCwd` is derived during render, so the frame that first shows
   * a new project must already know the listing has not arrived yet.
   */
  const btwRequestsRef = useRef(
    new Map<string, { sessionId: string; controller: AbortController }>(),
  );
  const [loadedProjects, setLoadedProjects] = useState<ReadonlySet<string>>(
    () =>
      bootHistoryCwd
        ? new Set([normalizeProjectPath(bootHistoryCwd)])
        : new Set(),
  );
  const loadedProjectsRef = useRef(loadedProjects);
  loadedProjectsRef.current = loadedProjects;
  /** Project whose listing failed, so the error cannot leak to another one. */
  const [historyErrorCwd, setHistoryErrorCwd] = useState<string | null>(null);

  const linkedSessionUpdatesRef = useRef<
    ReadonlyMap<string, LinkedSessionUpdate>
  >(new Map());
  const stopSettlingRef = useRef(new Map<string, Promise<unknown>>());
  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;
  const projectTerminalsRef = useRef(projectTerminals);
  projectTerminalsRef.current = projectTerminals;
  const projectTerminalFocusedRef = useRef(projectTerminalFocused);
  projectTerminalFocusedRef.current = projectTerminalFocused;
  const activeTabIdRef = useRef(activeTabId);
  activeTabIdRef.current = activeTabId;
  useLayoutEffect(() => commitTabSwitch(activeTabId), [activeTabId]);

  useLayoutEffect(() => {
    const migration = detachMonoTabs(
      tabs,
      sessions,
      activeTabId,
      projectCwd,
      (cwd) => newDefaultSession(cwd),
    );
    if (!migration) return;
    tabsRef.current = migration.tabs;
    sessionsRef.current = [...sessions, ...migration.addedSessions];
    setTabs(migration.tabs);
    setSessions(sessionsRef.current);
    setActiveTabIdState(migration.activeTabId);
    if (migration.agentViewId) {
      monoViewIdRef.current = migration.agentViewId;
      setMonoViewId(migration.agentViewId);
    }
  }, [tabs, sessions, activeTabId, projectCwd]);

  const projectWorktree = useWorktreeFocus(projectCwd);
  /** Tab or session id -> the workspace it was opened or moved in. A tab
   * belongs to the workspace it was opened in, whatever worktree it runs in:
   * opening a session, or moving one from its composer, never switches the
   * workspace. Unpinned tabs (restored ones) group by their own worktree. */
  // Only the default workspace's tabs were saved, so every restored tab
  // belongs to it, including one its composer moved to a worktree.
  const [restoredPins] = useState(
    () =>
      new Map(
        tabs.flatMap((tab) => {
          const project = workspaceTabCwd(tab, sessions);
          return project && !isRemoteProjectPath(project)
            ? [[tab.id, project] as const]
            : [];
        }),
      ),
  );
  const workspacePins = useRef(restoredPins);
  const tabWorkspace = useCallback(
    (tab: WorkspaceTab, list: readonly Session[]) => {
      const pinnedTab = workspacePins.current.get(tab.id);
      if (pinnedTab) return pinnedTab;
      for (const id of leafIds(tab.layout)) {
        const pinned = workspacePins.current.get(id);
        if (pinned) return pinned;
      }
      return workspaceTabWorktree(tab, list);
    },
    [],
  );
  const tabWorktreeOf = useCallback(
    (tab: WorkspaceTab) => tabWorkspace(tab, sessionsRef.current),
    [tabWorkspace],
  );
  /** Saved tabs: the app reopens on each project's default workspace, so
   * tabs from other worktrees close with it instead of piling up. */
  const keepWorkspaceTab = useCallback(
    (tab: WorkspaceTab) => {
      const project = workspaceTabCwd(tab, sessionsRef.current);
      if (!project || isRemoteProjectPath(project)) return true;
      const workspace = tabWorkspace(tab, sessionsRef.current);
      return !workspace || sameProjectPath(workspace, project);
    },
    [tabWorkspace],
  );

  return {
    ...state,
    shownMonoTabs,
    leaveCoveringMono,
    settingsSection,
    setSettingsSection,
    settingsAnchor,
    setSettingsAnchor,
    notificationProjectPath,
    setNotificationProjectPath,
    notificationSettingsRequest,
    setNotificationSettingsRequest,
    editorNavigation,
    requestEditorNavigation,
    filePickerOpen,
    filePickerOpenRef,
    filePickerInitialQuery,
    filePickerResetToken,
    openFilePicker,
    closeFilePicker,
    dirtyFiles,
    setDirtyFiles,
    dirtyFilesRef,
    fileErrorCounts,
    setFileErrorCounts,
    history,
    setHistory,
    purgeProviderSession,
    purgeProviderSessionQuietly,
    archiveProviderSessionQuietly,
    storedLinkedSessions,
    setStoredLinkedSessions,
    btwRequestsRef,
    loadedProjects,
    setLoadedProjects,
    loadedProjectsRef,
    historyErrorCwd,
    setHistoryErrorCwd,
    linkedSessionUpdatesRef,
    stopSettlingRef,
    tabsRef,
    projectTerminalsRef,
    projectTerminalFocusedRef,
    activeTabIdRef,
    projectWorktree,
    workspacePins,
    tabWorkspace,
    tabWorktreeOf,
    keepWorkspaceTab,
  };
}


export type WorkspaceSurfacesState = ReturnType<typeof useWorkspaceSurfaces>;
