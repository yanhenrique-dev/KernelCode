import type { WorkspaceTabNavigationState } from "./useWorkspaceTabNavigation";

import { useInboxComposerStart } from "../hooks/useInboxComposerStart";
import { useTabsClose } from "../hooks/useTabsClose";
import { useWorkspaceTabLifecycle } from "../hooks/useWorkspaceTabLifecycle";
import { useLinkedWorkItemUpdateNotice } from "../overlays/LinkedWorkItemPanels";
import { useRemoteDialogActions } from "../overlays/useRemoteDialogActions";
import { useTerminalOverlayActions } from "../overlays/useTerminalOverlayActions";
import { confirmDiscardUnsaved } from "../overlays/useWindowCloseGuard";
import { useFilePaneClose } from "../hooks/useFilePaneClose";
import { useProjectTerminalDock } from "../hooks/useProjectTerminalDock";
import { useDockTerminalShortcuts } from "../hooks/useDockTerminalShortcuts";
import { useWorkspaceTerminalOpen } from "../hooks/useWorkspaceTerminalOpen";
import { useCallback } from "react";
import { useMemo } from "react";
import { useStableValue } from "../../shared/hooks/useStableValue";
import { updateTerminalTab } from "../../features/workspace/model/layout";
import { collectWorktreeTabStats } from "../model/deckTabs";
import { selectDeckProjectTabs } from "../model/deckTabs";
import { patchProjectTerminals } from "../../features/projects/model/projectTerminal";
import type { TerminalMetaPatch } from "../../features/terminal/model/terminalTab";
import { forgetHarnessSession } from "../../integrations/harness";
import {
  rememberRemotePendingWorktree,
  rememberRemoteSession,
} from "./workspaceModelBridge";

export function useWorkspaceTabSurfaces(state: WorkspaceTabNavigationState) {
  const {
    activateTab,
    active,
    activeTab,
    activeTabId,
    activeTabIdRef,
    appendTab,
    closeMonoView,
    dirtyFilesRef,
    displayedTabNavigation,
    insetLayoutRef,
    lastDockSideRef,
    lastPersisted,
    leaveCoveringMono,
    linkedSessionUpdatesRef,
    monoViewIdRef,
    onNew,
    persistSession,
    projectCwd,
    projectCwdRef,
    projectTerminalFocusedRef,
    projectTerminalsRef,
    projectWorktree,
    refreshHistory,
    sessionDefaults,
    sessions,
    sessionsRef,
    setActiveTabId,
    setActiveTabIdState,
    setAutomationsViewOpen,
    setComposerFocused,
    setDirtyFiles,
    setInboxViewOpen,
    setLastDockSide,
    setNotesViewOpen,
    setProjectTerminalFocused,
    setProjectTerminals,
    setSearchViewOpen,
    setSessions,
    setSidebarTab,
    setTabs,
    sidebarCwd,
    t,
    tabCloseScope,
    tabWorkspace,
    tabWorktreeOf,
    tabs,
    tabsRef,
    terminalCwd,
    workspaceNavigation,
  } = state;

  const { setLinkedWorkItemUpdateCard, revealLinkedSessionUpdate } =
    useLinkedWorkItemUpdateNotice({
      sessionsRef,
      linkedSessionUpdatesRef,
      t,
      setSessions,
    });

  const { onStartInboxItem } = useInboxComposerStart({
    activeCwd: active?.cwd,
    sessionDefaults,
    projectCwd,
    setInboxViewOpen,
    setNotesViewOpen,
    setAutomationsViewOpen,
    setSearchViewOpen,
    setSidebarTab,
    setSessions,
    setActiveTabId,
    setComposerFocused,
    appendTab,
  });

  const {
    focusProjectTerminal,
    openProjectTerminal,
    onToggleProjectTerminal,
    onHideProjectTerminal,
    onProjectTerminalSide,
    onProjectTerminalSize,
    onSelectProjectTerminal,
    onReorderProjectTerminals,
    onCloseProjectTerminal,
    onCloseOtherProjectTerminals,
  } = useProjectTerminalDock({
    projectCwd,
    projectCwdRef,
    projectTerminalsRef,
    setProjectTerminals,
    setProjectTerminalFocused,
    setComposerFocused,
    lastDockSideRef,
    terminalCwd,
    setLastDockSide,
    leaveCoveringMono,
  });
  const {
    onOpenTerminal,
    onNewTerminal,
    onNewTerminalInSession,
    onNewTerminalTab,
  } = useWorkspaceTerminalOpen({
    projectCwd,
    projectCwdRef,
    terminalCwd,
    sidebarCwd,
    activeTab,
    sessionsRef,
    lastPersisted,
    appendTab,
    setActiveTabId,
    setComposerFocused,
    setSessions,
    setTabs,
    openProjectTerminal,
    forgetHarnessSession,
  });

  const onTerminalMetaChange = useCallback(
    (fileId: string, patch: TerminalMetaPatch) => {
      setProjectTerminals((prev) => patchProjectTerminals(prev, fileId, patch));
      setTabs((prev) =>
        prev.map((tab) => updateTerminalTab(tab, fileId, patch)),
      );
    },
    [],
  );

  const onToggleRunningTerminal = useTerminalOverlayActions({
    projectTerminalsRef,
    tabsRef,
    activeTabIdRef,
    focusProjectTerminal,
    setProjectTerminals,
    setProjectTerminalFocused,
    setActiveTabId,
    setTabs,
    setComposerFocused,
  });

  const { onCloseTab, onCloseTabs, onCloseOtherTabs } = useTabsClose({
    tabsRef,
    sessionsRef,
    activeTabIdRef,
    dirtyFilesRef,
    displayedTabNavigation,
    insetLayoutRef,
    tabCloseScope,
    tabWorktreeOf,
    setTabs,
    setDirtyFiles,
    setActiveTabId: setActiveTabIdState,
    activateTab,
    persistSession,
    rememberRemoteSession,
    rememberRemotePendingWorktree,
    refreshHistory,
    sidebarCwd,
    confirmDiscard: confirmDiscardUnsaved,
  });

  const { onCloseFile, onCloseOtherFiles } = useFilePaneClose({
    tabsRef,
    sessionsRef,
    activeTabId,
    dirtyFilesRef,
    displayedTabNavigation,
    projectCwd,
    tabCloseScope,
    tabWorktreeOf,
    setTabs,
    setSessions,
    setDirtyFiles,
    setComposerFocused,
    onCloseTab,
    confirmDiscard: confirmDiscardUnsaved,
  });

  const {
    onClearTabSession,
    onCloseEveryTab,
    onCloseAllTabs,
    onClosePane,
    onCloseTitleTab,
  } = useWorkspaceTabLifecycle({
    activeTab,
    tabsRef,
    sessionsRef,
    activeTabIdRef,
    dirtyFilesRef,
    displayedTabNavigation,
    insetLayoutRef,
    monoViewIdRef,
    tabCloseScope,
    tabWorktreeOf,
    tabWorkspace,
    projectCwd,
    sidebarCwd,
    closeMonoView,
    onCloseTab,
    onCloseTabs,
    onCloseFile,
    persistSession,
    rememberRemoteSession,
    rememberRemotePendingWorktree,
    refreshHistory,
    setTabs,
    setSessions,
    setDirtyFiles,
    setComposerFocused,
    confirmDiscard: confirmDiscardUnsaved,
  });

  const {
    remoteProjectDialogOpen,
    setRemoteProjectDialogOpen,
    onSelectRemoteSession,
    onRemoteSessionDeleted,
  } = useRemoteDialogActions({
    tabsRef,
    sessionsRef,
    sessionDefaults,
    tabCloseScope,
    tabWorktreeOf,
    activateTab,
    appendTab,
    setSessions,
    setActiveTabId,
    setSearchViewOpen,
    setInboxViewOpen,
    setNotesViewOpen,
    setAutomationsViewOpen,
    onClearTabSession,
    onCloseTab,
  });

  const { onNewFocused, onCloseFocused } = useDockTerminalShortcuts(
    useStableValue({
      terminals: projectTerminalsRef,
      projectCwd: projectCwdRef,
      dockFocused: projectTerminalFocusedRef,
      onNewTerminal,
      onNew,
      onCloseProjectTerminal,
      onClosePane,
    }),
  );

  /** Open tabs per workspace in the sidebar's project, keyed by worktree
   * path, so the switcher can show what each worktree still has open. */
  const worktreeTabStats = useMemo(
    () =>
      collectWorktreeTabStats({
        tabs,
        sessions,
        sidebarCwd,
        tabWorkspace,
      }),
    [tabs, sessions, sidebarCwd, tabWorkspace, workspaceNavigation.revision],
  );
  const deckProjectTabs = useMemo(
    () =>
      selectDeckProjectTabs({
        tabs,
        sessions,
        activeTabId,
        projectCwd,
        projectWorktreePath: projectWorktree?.path,
        tabWorkspace,
      }),
    [
      activeTabId,
      tabs,
      sessions,
      projectCwd,
      projectWorktree?.path,
      tabWorkspace,
      workspaceNavigation.revision,
    ],
  );

  return {
    ...state,
    setLinkedWorkItemUpdateCard,
    revealLinkedSessionUpdate,
    onStartInboxItem,
    focusProjectTerminal,
    onToggleProjectTerminal,
    onHideProjectTerminal,
    onProjectTerminalSide,
    onProjectTerminalSize,
    onSelectProjectTerminal,
    onReorderProjectTerminals,
    onCloseProjectTerminal,
    onCloseOtherProjectTerminals,
    onOpenTerminal,
    onNewTerminal,
    onNewTerminalInSession,
    onNewTerminalTab,
    onTerminalMetaChange,
    onToggleRunningTerminal,
    onCloseTab,
    onCloseTabs,
    onCloseOtherTabs,
    onCloseFile,
    onCloseOtherFiles,
    onCloseEveryTab,
    onCloseAllTabs,
    onClosePane,
    onCloseTitleTab,
    remoteProjectDialogOpen,
    setRemoteProjectDialogOpen,
    onSelectRemoteSession,
    onRemoteSessionDeleted,
    onNewFocused,
    onCloseFocused,
    worktreeTabStats,
    deckProjectTabs,
  };
}


export type WorkspaceTabSurfacesState = ReturnType<typeof useWorkspaceTabSurfaces>;
