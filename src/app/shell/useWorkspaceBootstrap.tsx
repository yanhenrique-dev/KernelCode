import { useLocale } from "../../shared/lib/locale";
import type { DisplayedTabNavigation } from "../hooks/useDisplayedTabClose";
import { useMonoWorkspaceView } from "../hooks/useMonoWorkspaceView";
import { useSidebarRailState } from "../hooks/useSidebarRailState";
import { useFilesSearchState } from "../hooks/useFilesSearchState";
import { useWorkspaceSessionState } from "../../features/sessions/model/sessionStateStore";
import type { AppProps } from "./Workspace";
import { listen } from "../../platform/tauri/events";
import { useCallback } from "react";
import { useEffect } from "react";
import { useRef } from "react";
import { useState } from "react";
import { loadProjectRailOpen } from "../../features/settings/model/appearance";
import { loadSessionSidebarOpen } from "../../features/settings/model/appearance";
import { saveProjectRailOpen } from "../../features/settings/model/appearance";
import { saveSessionSidebarOpen } from "../../features/settings/model/appearance";
import { useFullscreen } from "../../platform/tauri/useFullscreen";
import { newTab } from "../../features/workspace/model/layout";
import type { WorkspaceTab } from "../../features/workspace/model/layout";
import { findProjectTerminal } from "../../features/projects/model/projectTerminal";
import type { DockSide } from "../../features/projects/model/projectTerminal";
import type { ProjectTerminalDock as ProjectTerminal } from "../../features/projects/model/projectTerminal";
import { lastProjectPath } from "../../features/projects/model/recents";
import { loadRecents } from "../../features/projects/model/recents";
import { looksLikeProject } from "../../features/projects/model/recents";
import { rememberProject } from "../../features/projects/model/recents";
import { newDefaultSession } from "../../features/sessions/model/session";
import { removeArtifactCard } from "../../features/artifacts/data/artifacts";
import { ARTIFACT_DELETED_EVENT } from "../../features/artifacts/data/artifacts";
import type { InboxSessionPortal } from "../../features/inbox/ui/InboxDiscussionPanel";
import { loadCollapsedProjectRailMode } from "../../features/settings/model/settings";

export function useWorkspaceBootstrap(props: AppProps) {
  const {
    windowTransfer = null,
    resumed = null,
    installedUpdate = null,
    history: bootHistory = [],
    historyCwd: bootHistoryCwd = null,
  } = props;

  const { t } = useLocale();
  const { fullscreen, toggle: toggleFullscreen } = useFullscreen();
  const [projectCwd, setProjectCwd] = useState(
    () =>
      windowTransfer?.projectCwd ??
      resumed?.projectCwd ??
      lastProjectPath() ??
      "~",
  );
  const [recents, setRecents] = useState(() =>
    resumed?.projectCwd && looksLikeProject(resumed.projectCwd)
      ? rememberProject(resumed.projectCwd)
      : loadRecents(),
  );
  const [seed] = useState(() => {
    const cwd = lastProjectPath() ?? "~";
    const session = newDefaultSession(cwd);
    const tab = newTab(session.id);
    return { session, tab };
  });
  const {
    sessions,
    setSessions,
    sessionsRef,
    store: sessionState,
  } = useWorkspaceSessionState(
    () => windowTransfer?.sessions ?? resumed?.sessions ?? [seed.session],
  );
  const switchingWorktrees = useRef(new Map<string, string>());
  const removingWorktreePaths = useRef(new Set<string>());
  const [tabs, setTabs] = useState<WorkspaceTab[]>(
    () => windowTransfer?.tabs ?? resumed?.tabs ?? [seed.tab],
  );
  const [projectTerminals, setProjectTerminals] = useState<ProjectTerminal[]>(
    () => windowTransfer?.projectTerminals ?? resumed?.projectTerminals ?? [],
  );
  /** Dock side a brand-new project's terminal starts with, persisted in the workspace snapshot. */
  const [lastDockSide, setLastDockSide] = useState<DockSide | null>(
    () => resumed?.lastDockSide ?? null,
  );
  const lastDockSideRef = useRef(lastDockSide);
  lastDockSideRef.current = lastDockSide;
  const [projectTerminalFocused, setProjectTerminalFocused] = useState(false);
  const [activeTabId, setActiveTabIdState] = useState(
    () => windowTransfer?.activeTabId ?? resumed?.activeTabId ?? seed.tab.id,
  );
  const {
    monoViewId,
    monoOverviewOpen,
    monoOverviewTab,
    monoSettingsFor,
    monoOverviewDocument,
    monoActivity,
    monoShownSessionFocused,
    monoChangesRequest,
    shownMonoSessionId,
    setMonoViewId,
    setMonoOverviewOpen,
    setMonoOverviewTab,
    setMonoSettingsFor,
    setMonoShownSession,
    setMonoOverviewDocument,
    setMonoActivity,
    setMonoShownSessionFocused,
    setMonoChangesRequest,
    monoViewIdRef,
    shownMonoSessionIdRef,
    monoViewRequest,
    onOpenMonoArtifact,
    onShowMonoActivity,
    closeMonoView,
  } = useMonoWorkspaceView();
  useEffect(() => {
    const listening = listen<string>(
      ARTIFACT_DELETED_EVENT,
      ({ payload: id }) => {
        const previous = sessionsRef.current;
        const updated = previous.map((session) =>
          removeArtifactCard(session, id),
        );
        if (updated.some((session, index) => session !== previous[index])) {
          sessionsRef.current = updated;
          setSessions(updated);
        }
        setMonoOverviewDocument((current) => (current === id ? null : current));
      },
    );
    return () => {
      void listening.then((unlisten) => unlisten()).catch(() => undefined);
    };
  }, []);
  const [composerFocused, setComposerFocused] = useState(() => {
    if (windowTransfer) return true;
    if (!resumed) return false;
    const tab =
      resumed.tabs.find((entry) => entry.id === resumed.activeTabId) ??
      resumed.tabs[0];
    return (
      !!tab && resumed.sessions.some((session) => session.id === tab.focusedId)
    );
  });
  const [composerFocusToken, setComposerFocusToken] = useState(0);
  /** Tab id -> project name, kept in sync with the rendered title tabs. */
  const tabProjectsRef = useRef(new Map<string, string>());
  const displayedTabNavigation = useRef<DisplayedTabNavigation>({
    tabs: [],
    activeId: "",
  });
  const projectOfTab = useCallback(
    (id: string) => tabProjectsRef.current.get(id),
    [],
  );
  const {
    projectRailOpen,
    sessionSidebarOpen,
    collapsedProjectRailMode,
    setCollapsedProjectRailMode,
    toggleSessionSidebar: onToggleSessionSidebar,
    toggleProjectRail: onToggleProjectRail,
  } = useSidebarRailState({
    loadProjectRailOpen,
    loadSessionSidebarOpen,
    loadCollapsedProjectRailMode,
    saveProjectRailOpen,
    saveSessionSidebarOpen,
  });
  const tabCloseScope = "project" as const;
  const currentProjectDock = findProjectTerminal(projectTerminals, projectCwd);
  const dockVisible = !!currentProjectDock?.open;
  const {
    filesSearchOpen,
    setFilesSearchOpen,
    searchFocusToken,
    openFilesSearch,
  } = useFilesSearchState();
  const [searchViewOpen, setSearchViewOpen] = useState(false);
  const [searchViewFocusToken, setSearchViewFocusToken] = useState(0);
  const [inboxViewOpen, setInboxViewOpen] = useState(false);
  const [inboxAskPortal, setInboxAskPortal] =
    useState<InboxSessionPortal | null>(null);

  return {
    t,
    fullscreen,
    toggleFullscreen,
    projectCwd,
    setProjectCwd,
    recents,
    setRecents,
    sessions,
    setSessions,
    sessionsRef,
    sessionState,
    switchingWorktrees,
    removingWorktreePaths,
    tabs,
    setTabs,
    projectTerminals,
    setProjectTerminals,
    lastDockSide,
    setLastDockSide,
    lastDockSideRef,
    projectTerminalFocused,
    setProjectTerminalFocused,
    activeTabId,
    setActiveTabIdState,
    monoViewId,
    monoOverviewOpen,
    monoOverviewTab,
    monoSettingsFor,
    monoOverviewDocument,
    monoActivity,
    monoShownSessionFocused,
    monoChangesRequest,
    shownMonoSessionId,
    setMonoViewId,
    setMonoOverviewOpen,
    setMonoOverviewTab,
    setMonoSettingsFor,
    setMonoShownSession,
    setMonoOverviewDocument,
    setMonoActivity,
    setMonoShownSessionFocused,
    setMonoChangesRequest,
    monoViewIdRef,
    shownMonoSessionIdRef,
    monoViewRequest,
    onOpenMonoArtifact,
    onShowMonoActivity,
    closeMonoView,
    composerFocused,
    setComposerFocused,
    composerFocusToken,
    setComposerFocusToken,
    tabProjectsRef,
    displayedTabNavigation,
    projectOfTab,
    projectRailOpen,
    sessionSidebarOpen,
    collapsedProjectRailMode,
    setCollapsedProjectRailMode,
    onToggleSessionSidebar,
    onToggleProjectRail,
    tabCloseScope,
    currentProjectDock,
    dockVisible,
    filesSearchOpen,
    setFilesSearchOpen,
    searchFocusToken,
    openFilesSearch,
    searchViewOpen,
    setSearchViewOpen,
    searchViewFocusToken,
    setSearchViewFocusToken,
    inboxViewOpen,
    setInboxViewOpen,
    inboxAskPortal,
    setInboxAskPortal,
    windowTransfer,
    resumed,
    installedUpdate,
    bootHistory,
    bootHistoryCwd,
  };
}


export type WorkspaceBootstrapState = ReturnType<typeof useWorkspaceBootstrap>;
