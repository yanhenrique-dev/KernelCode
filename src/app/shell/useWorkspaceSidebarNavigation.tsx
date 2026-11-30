import type { WorkspaceSidebarDataState } from "./useWorkspaceSidebarData";

import { useSessionOpenActions } from "../hooks/useSessionOpenActions";
import { useAppViewNavigation } from "../hooks/useAppViewNavigation";
import { useLinkedWorkItemOpen } from "../overlays/LinkedWorkItemPanels";
import { useFilePickerActions } from "../overlays/useFilePickerActions";
import { useCallback } from "react";
import { useEffect } from "react";
import { useRef } from "react";

export function useWorkspaceSidebarNavigation(state: WorkspaceSidebarDataState) {
  const {
    addLinkedWorkItemPanel,
    automationsViewOpen,
    closeFilePicker,
    closeMonoView,
    dirtyFilesRef,
    dockVisible,
    ensureOpenSession,
    history,
    inboxViewOpen,
    insetLayout,
    linkedWorkItemPanelRequest,
    notesViewOpen,
    onSelectHistorySession,
    onSubmit,
    onToggleProjectRail,
    onToggleSessionSidebar,
    openAppViews,
    openFilePicker,
    openFilesSearch,
    searchViewFocusToken,
    searchViewOpen,
    sessionDefaults,
    sessionsRef,
    setAutomationsViewOpen,
    setInboxViewOpen,
    setNotesViewOpen,
    setNotificationProjectPath,
    setNotificationSettingsRequest,
    setOpenAppViews,
    setProjectCwd,
    setProjectTerminalFocused,
    setRecents,
    setSearchViewFocusToken,
    setSearchViewOpen,
    setSessions,
    setSettingsAnchor,
    setSettingsOpen,
    setSettingsSection,
    setSidebarTab,
    settingsOpen,
    sidebarCwd,
    sidebarTab,
    workspaceNavigation,
  } = state;

  const onToggleSidebar = useCallback(() => {
    if (insetLayout) {
      onToggleSessionSidebar();
      return;
    }
    onToggleProjectRail();
  }, [insetLayout, onToggleProjectRail, onToggleSessionSidebar]);

  // The inset layout's sidebar already answers the primary toggle, so the
  // session sidebar's shortcut takes the right panel instead.
  const rightPanelToggleRef = useRef<(() => void) | null>(null);
  const onToggleSessionSidebarShortcut = useCallback(() => {
    if (insetLayout) {
      rightPanelToggleRef.current?.();
      return;
    }
    onToggleSessionSidebar();
  }, [insetLayout, onToggleSessionSidebar]);

  const { onGoToFile, onOpenCommandPalette, onReload, onFindInProject } =
    useFilePickerActions({
      setSearchViewOpen,
      setInboxViewOpen,
      setNotesViewOpen,
      setAutomationsViewOpen,
      setSidebarTab,
      openFilePicker,
      openFilesSearch,
      dirtyFilesRef,
    });

  const {
    closeAllViews,
    removeAppView,
    onOpenSearch,
    onLeaveSearch,
    onOpenInbox,
    onLeaveInbox,
    onOpenNotes,
    onLeaveNotes,
    onOpenAutomations,
    onLeaveAutomations,
    openSettings,
    onOpenSettings,
    onOpenProviderSettings,
    onOpenNotificationSettings,
    onOpenInboxIntegrations,
    onCloseSettings,
    onSelectSettingsSection,
  } = useAppViewNavigation({
    state: {
      searchViewOpen,
      inboxViewOpen,
      notesViewOpen,
      automationsViewOpen,
      settingsOpen,
      searchViewFocusToken,
      openAppViews,
    },
    setters: {
      setSearchViewOpen,
      setInboxViewOpen,
      setNotesViewOpen,
      setAutomationsViewOpen,
      setSettingsOpen,
      setSearchViewFocusToken,
      setOpenAppViews,
      setSettingsSection,
      setSettingsAnchor,
      setNotificationProjectPath,
      setNotificationSettingsRequest,
    },
    workspaceNavigation,
    closeMonoView,
    closeFilePicker,
  });

  const onOpenLinkedWorkItem = useLinkedWorkItemOpen({
    addPanel: addLinkedWorkItemPanel,
    requestRef: linkedWorkItemPanelRequest,
    sessionsRef,
    history,
    sidebarCwd,
    closeAllViews,
    closeFilePicker,
    onSelectHistorySession,
  });

  const {
    onOpenInboxSession,
    onRepairChecks,
    onOpenAutomationSession,
    onOpenArchivedSession,
  } = useSessionOpenActions({
    sessionsRef,
    history,
    sessionDefaults,
    onLeaveInbox,
    onSelectHistorySession,
    ensureOpenSession,
    onSubmit,
    closeAllViews,
    closeFilePicker,
    setSidebarTab,
    setInboxViewOpen,
    setNotesViewOpen,
    setSearchViewOpen,
    setSettingsOpen,
    setProjectCwd,
    setRecents,
    setSessions,
  });

  useEffect(() => {
    if (sidebarTab === "inbox") setSidebarTab("sessions");
  }, [sidebarTab]);

  useEffect(() => {
    if (!dockVisible) setProjectTerminalFocused(false);
  }, [dockVisible]);

  return {
    ...state,
    onToggleSidebar,
    rightPanelToggleRef,
    onToggleSessionSidebarShortcut,
    onGoToFile,
    onOpenCommandPalette,
    onReload,
    onFindInProject,
    closeAllViews,
    removeAppView,
    onOpenSearch,
    onLeaveSearch,
    onOpenInbox,
    onLeaveInbox,
    onOpenNotes,
    onLeaveNotes,
    onOpenAutomations,
    onLeaveAutomations,
    openSettings,
    onOpenSettings,
    onOpenProviderSettings,
    onOpenNotificationSettings,
    onOpenInboxIntegrations,
    onCloseSettings,
    onSelectSettingsSection,
    onOpenLinkedWorkItem,
    onOpenInboxSession,
    onRepairChecks,
    onOpenAutomationSession,
    onOpenArchivedSession,
  };
}


export type WorkspaceSidebarNavigationState = ReturnType<typeof useWorkspaceSidebarNavigation>;
