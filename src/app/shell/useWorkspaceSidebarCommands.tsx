import type { WorkspaceSidebarActionsState } from "./useWorkspaceSidebarActions";

import { useProjectTerminalDockAnimation } from "../hooks/useProjectTerminalDockAnimation";
import { useDisplayedTabOrder } from "../hooks/useDisplayedTabOrder";
import { useRemoteSnapshot } from "../overlays/useRemoteDialogActions";
import { useDisplayedTabShortcuts } from "../hooks/useDisplayedTabShortcuts";
import { useWorkspaceShortcuts } from "../hooks/useWorkspaceShortcuts";
import { useCallback } from "react";
import { useRef } from "react";

export function useWorkspaceSidebarCommands(state: WorkspaceSidebarActionsState) {
  const {
    activeAppView,
    activeTabId,
    automationsViewOpenRef,
    currentProjectDock,
    displayedTabNavigation,
    dockVisible,
    filePickerOpenRef,
    inboxViewOpenRef,
    insetLayout,
    insetLayoutRef,
    monoCovers,
    monoViewIdRef,
    monoViewTabId,
    notesViewOpenRef,
    onActivate,
    onArchiveFocusedSession,
    onCloseAllDisplayedTabs,
    onCloseAllTabs,
    onCloseDisplayedTabs,
    onCloseOtherTabs,
    onCloseVisibleTab,
    onFindInProject,
    onFocusDir,
    onGoToFile,
    onNavigateProjectList,
    onNavigateSessionList,
    onNewFocused,
    onNewTerminal,
    onNewTerminalTab,
    onNext,
    onOpenApprovalSession,
    onOpenCommandPalette,
    onOpenInbox,
    onOpenNotes,
    onOpenSearch,
    onPrev,
    onProjectTerminalSize,
    onReload,
    onReorderTabs,
    onSelectTitleTab,
    onSplit,
    onToggleMono,
    onToggleProjectTerminal,
    onToggleSessionSidebarShortcut,
    onToggleSidebar,
    onVisitBack,
    onVisitForward,
    openSettings,
    pickProject,
    projectCwd,
    projectCwdRef,
    projectTerminalsRef,
    searchViewOpenRef,
    sessionsRef,
    setSessions,
    setTitleTabOrder,
    settingsOpenRef,
    titleTabs,
    toggleFullscreen,
    whatsNewVersionRef,
  } = state;

  const onReorderDisplayedTabs = useDisplayedTabOrder({
    setTitleTabOrder,
    onReorderTabs,
  });
  const {
    onCycleVisibleTab,
    onActivateVisibleTab,
    onCloseOtherVisibleTabs,
    onCloseAllVisibleTabs,
  } = useDisplayedTabShortcuts({
    insetLayout,
    monoCovers,
    monoViewTabId,
    activeAppView,
    activeTabId,
    titleTabs,
    displayedTabNavigation,
    onSelectTitleTab,
    onNext,
    onPrev,
    onActivate,
    onCloseOtherTabs,
    onCloseAllTabs,
    onCloseDisplayedTabs,
    onCloseAllDisplayedTabs,
  });

  const actions = useRef({
    onNewFocused,
    onArchiveFocusedSession,
    onCloseOtherTabs: onCloseOtherVisibleTabs,
    onCloseAllTabs: onCloseAllVisibleTabs,
    onCloseFocused: onCloseVisibleTab,
    onNext: () => onCycleVisibleTab(1),
    onPrev: () => onCycleVisibleTab(-1),
    onVisitBack,
    onVisitForward,
    onActivate: onActivateVisibleTab,
    onSplit,
    onFocusDir,
    onToggleSidebar,
    onToggleSessionSidebar: onToggleSessionSidebarShortcut,
    onToggleMono,
    onGoToFile,
    onOpenCommandPalette,
    onReload,
    onFindInProject,
    onOpenSearch,
    onOpenInbox,
    onOpenNotes,
    pickProject,
    onNewTerminal,
    onNewTerminalTab,
    onToggleProjectTerminal,
    onNavigateSessionList,
    onNavigateProjectList,
    openSettings,
    onOpenApprovalSession,
  });
  actions.current = {
    onNewFocused,
    onArchiveFocusedSession,
    onCloseOtherTabs: onCloseOtherVisibleTabs,
    onCloseAllTabs: onCloseAllVisibleTabs,
    onCloseFocused: onCloseVisibleTab,
    onNext: () => onCycleVisibleTab(1),
    onPrev: () => onCycleVisibleTab(-1),
    onVisitBack,
    onVisitForward,
    onActivate: onActivateVisibleTab,
    onSplit,
    onFocusDir,
    onToggleSidebar,
    onToggleSessionSidebar: onToggleSessionSidebarShortcut,
    onToggleMono,
    onGoToFile,
    onOpenCommandPalette,
    onReload,
    onFindInProject,
    onOpenSearch,
    onOpenInbox,
    onOpenNotes,
    pickProject,
    onNewTerminal,
    onNewTerminalTab,
    onToggleProjectTerminal,
    onNavigateSessionList,
    onNavigateProjectList,
    openSettings,
    onOpenApprovalSession,
  };

  useWorkspaceShortcuts({
    actions,
    sessionsRef,
    toggleFullscreen,
    searchViewOpen: searchViewOpenRef,
    inboxViewOpen: inboxViewOpenRef,
    notesViewOpen: notesViewOpenRef,
    automationsViewOpen: automationsViewOpenRef,
    settingsOpen: settingsOpenRef,
    filePickerOpen: filePickerOpenRef,
    whatsNewVersion: whatsNewVersionRef,
    insetLayout: insetLayoutRef,
  });

  const { dockGridRef, paintDockSize, commitDockSize, dockClosingShown } =
    useProjectTerminalDockAnimation({
      projectTerminalsRef,
      projectCwdRef,
      monoViewIdRef,
      onProjectTerminalSize,
      currentProjectDock,
      dockVisible,
      monoCovers,
      insetLayout,
      projectCwd,
    });

  const onRemoteSnapshot = useRemoteSnapshot({ setSessions });

  const onManageWorktrees = useCallback(
    () => openSettings("worktrees"),
    [openSettings],
  );

  return {
    ...state,
    onReorderDisplayedTabs,
    actions,
    dockGridRef,
    paintDockSize,
    commitDockSize,
    dockClosingShown,
    onRemoteSnapshot,
    onManageWorktrees,
  };
}


export type WorkspaceSidebarCommandsState = ReturnType<typeof useWorkspaceSidebarCommands>;
