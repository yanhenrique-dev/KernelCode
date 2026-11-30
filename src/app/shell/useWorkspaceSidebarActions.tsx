import type { WorkspaceSidebarNavigationState } from "./useWorkspaceSidebarNavigation";

import { useDisplayedTabClose } from "../hooks/useDisplayedTabClose";
import { useNavigationMenuActions } from "../overlays/useNavigationMenuActions";
import { useMemo } from "react";
import { appViewTabId } from "../../features/workspace/model/appViewTabs";
import { isFilesystemTab } from "../../features/workspace/model/layout";

export function useWorkspaceSidebarActions(state: WorkspaceSidebarNavigationState) {
  const {
    activateTab,
    activeAppView,
    activeSessionPrefetch,
    activeTabId,
    activeTabIdRef,
    automationsViewOpen,
    closeAllViews,
    closeMonoView,
    displayedTabNavigation,
    ensureOpenSession,
    inboxViewOpen,
    insetLayout,
    linkedSessionUpdatesRef,
    loadStoredSession,
    loadedSessionCache,
    monoCovers,
    monoViewIdRef,
    monoViewTabId,
    notesViewOpen,
    onCloseEveryTab,
    onCloseFocused,
    onCloseSettings,
    onCloseTabs,
    onCloseTitleTab,
    onOpenAutomations,
    onOpenInbox,
    onOpenMono,
    onOpenNotes,
    onOpenSearch,
    onSelectHistorySession,
    onSelectProject,
    onSelectRemoteSession,
    onVisitBack,
    onVisitForward,
    projectCwdRef,
    removeAppView,
    removingSessionIds,
    revealLinkedSessionUpdate,
    searchViewOpen,
    sessionLoads,
    sessionNavigationIdsRef,
    sessionsRef,
    setAutomationsViewOpen,
    setComposerFocused,
    setInboxViewOpen,
    setNotesViewOpen,
    setOpenMonoTabs,
    setSearchViewOpen,
    setSettingsOpen,
    setTabs,
    setTitleTabOrder,
    settingsOpen,
    tabs,
    tabsRef,
    titleTabs,
  } = state;

  const openFilePaths = useMemo(() => {
    const paths: string[] = [];
    const seen = new Set<string>();
    for (const tab of tabs) {
      for (const pane of tab.editorPanes) {
        for (const file of pane.files) {
          if (!isFilesystemTab(file) || seen.has(file.path)) continue;
          seen.add(file.path);
          paths.push(file.path);
        }
      }
    }
    return paths;
  }, [tabs]);

  const {
    onPrefetchHistorySession,
    onSessionNavigationOrder,
    onNavigateSessionList,
    onNavigateProjectList,
    onRailBack,
    onRailForward,
    onSelectTitleTab,
  } = useNavigationMenuActions({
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
  });

  displayedTabNavigation.current = {
    tabs: insetLayout ? titleTabs : [],
    activeId: settingsOpen
      ? ""
      : monoCovers
        ? (monoViewTabId ?? "")
        : activeAppView
          ? appViewTabId(activeAppView)
          : activeTabId,
    select: onSelectTitleTab,
  };

  const {
    onCloseDisplayedTab,
    onCloseDisplayedTabs,
    onCloseAllDisplayedTabs,
    onCloseVisibleTab,
  } = useDisplayedTabClose({
    displayedTabNavigation,
    activeTabIdRef,
    insetLayout,
    monoCovers,
    monoViewTabId,
    activeAppView,
    removeAppView,
    closeMonoView,
    setOpenMonoTabs,
    setTitleTabOrder,
    onCloseTitleTab,
    onCloseTabs,
    onCloseEveryTab,
    onCloseFocused,
  });

  return {
    ...state,
    openFilePaths,
    onPrefetchHistorySession,
    onSessionNavigationOrder,
    onNavigateSessionList,
    onNavigateProjectList,
    onRailBack,
    onRailForward,
    onSelectTitleTab,
    onCloseDisplayedTab,
    onCloseDisplayedTabs,
    onCloseAllDisplayedTabs,
    onCloseVisibleTab,
  };
}


export type WorkspaceSidebarActionsState = ReturnType<typeof useWorkspaceSidebarActions>;
