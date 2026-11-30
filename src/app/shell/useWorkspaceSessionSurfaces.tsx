import type { WorkspaceSessionLoadState } from "./useWorkspaceSessionLoad";

import { useWorkspacePanePlacement } from "../hooks/useWorkspacePanePlacement";
import { useMonoOverlayActions } from "../overlays/useMonoOverlayActions";
import { useMonoLaunchedActions } from "../overlays/useMonoLaunchedActions";
import { useReminderNotices } from "../overlays/useReminderNotices";
import { useSessionDeleteDialogState } from "../overlays/useSessionDeleteDialogState";
import { useSessionMenuActions } from "../overlays/useSessionMenuActions";
import { useWorktreeRemoval } from "../overlays/useWorktreeRemoval";
import { useEffect } from "react";
import { useRef } from "react";
import { forgetHarnessSession } from "../../integrations/harness";
import { findMono } from "../../features/monos/model/mono";
import { loadOpenMono } from "../../features/monos/model/mono";
import { saveOpenMono } from "../../features/monos/model/mono";

export function useWorkspaceSessionSurfaces(state: WorkspaceSessionLoadState) {
  const {
    appendTab,
    closeFilePicker,
    closeMonoView,
    ensureOpenSession,
    focusOpenSession,
    history,
    inboxAskPortal,
    inboxViewOpen,
    insetLayoutRef,
    invalidateLoadedSession,
    lastBoundProvider,
    lastPersisted,
    lastPersistedUserBlock,
    linkedSessionUpdatesRef,
    loadedSessionCache,
    monoOverviewOpen,
    monoViewIdRef,
    monoViewRequest,
    monosEnabled,
    pendingPersist,
    persistSession,
    projectCwdRef,
    projectTerminalsRef,
    refreshHistory,
    removingSessionIds,
    removingWorktreePaths,
    replaceBlankPaneWithSession,
    revealLinkedSessionUpdate,
    sessions,
    sessionsRef,
    setActiveTabId,
    setAutomationsViewOpen,
    setComposerFocusToken,
    setComposerFocused,
    setHistory,
    setInboxViewOpen,
    setInspectedWorkerId,
    setLinkedWorkItemUpdateCard,
    setMonoActivity,
    setMonoOverviewDocument,
    setMonoOverviewOpen,
    setMonoOverviewTab,
    setMonoSettingsFor,
    setMonoShownSession,
    setMonoShownSessionFocused,
    setMonoViewId,
    setNotesViewOpen,
    setOpenMonoTabs,
    setProjectCwd,
    setProjectTerminalFocused,
    setRecents,
    setSearchViewOpen,
    setSessions,
    setSettingsOpen,
    setSidebarTab,
    setStoredLinkedSessions,
    setTabs,
    shownMonoSessionIdRef,
    sidebarCwd,
    stopSessionForRemoval,
    switchingWorktrees,
    t,
    tabCloseScope,
    tabsRef,
    windowTransfer,
    workspaceNavigation,
  } = state;

  useEffect(() => {
    if (!inboxAskPortal || !inboxViewOpen) return;
    setComposerFocused(true);
  }, [inboxAskPortal, inboxViewOpen]);

  /** The last Mono opened, which the shortcut brings back. */
  const lastMonoIdRef = useRef<string | undefined>(undefined);

  /** A Mono's conversation is a view over the existing workspace tabs. */
  const {
    onOpenMono,
    onToggleMono,
    onCreateMono,
    onResetMono,
    onToggleMonoOverview,
  } = useMonoOverlayActions({
    t,
    sessionsRef,
    removingSessionIds,
    pendingPersist,
    lastPersisted,
    lastPersistedUserBlock,
    lastBoundProvider,
    monoViewIdRef,
    monoViewRequest,
    lastMonoIdRef,
    insetLayoutRef,
    workspaceNavigation,
    ensureOpenSession,
    invalidateLoadedSession,
    stopSessionForRemoval,
    closeMonoView,
    monosEnabled,
    monoOverviewOpen,
    setMonoViewId,
    setMonoActivity,
    setMonoOverviewOpen,
    setMonoSettingsFor,
    setMonoShownSession,
    setMonoShownSessionFocused,
    setMonoOverviewDocument,
    setOpenMonoTabs,
    setProjectTerminalFocused,
    setComposerFocused,
    setComposerFocusToken,
    setSessions,
    setHistory,
    setStoredLinkedSessions,
    setSearchViewOpen,
    setInboxViewOpen,
    setNotesViewOpen,
    setAutomationsViewOpen,
  });

  // A Mono open when the app last closed opens again; a moved window keeps
  // what it carried.
  const reopenedMono = useRef(false);
  useEffect(() => {
    if (reopenedMono.current) return;
    reopenedMono.current = true;
    if (windowTransfer || !monosEnabled) return;
    const monoId = loadOpenMono();
    if (monoId && findMono(monoId)) void onOpenMono(monoId);
    else if (monoId) saveOpenMono(undefined);
  }, [monosEnabled, onOpenMono, windowTransfer]);

  const {
    onSelectHistorySession,
    onRenameHistorySession,
    onPlaceSessionInFolder,
  } = useSessionMenuActions({
    sessionsRef,
    loadedSessionCache,
    lastPersisted,
    linkedSessionUpdatesRef,
    sidebarCwd,
    workspaceNavigation,
    ensureOpenSession,
    focusOpenSession,
    replaceBlankPaneWithSession,
    revealLinkedSessionUpdate,
    appendTab,
    invalidateLoadedSession,
    persistSession,
    refreshHistory,
    onOpenMono,
    setInspectedWorkerId,
    setSessions,
    setSearchViewOpen,
    setInboxViewOpen,
    setNotesViewOpen,
    setAutomationsViewOpen,
    setSettingsOpen,
    setProjectCwd,
    setActiveTabId,
    setComposerFocused,
  });

  const {
    onOpenMonoLaunchedSession,
    showMonoLaunchedSession,
    onOpenMonoSession,
  } = useMonoLaunchedActions({
    t,
    ensureOpenSession,
    onSelectHistorySession,
    shownMonoSessionIdRef,
    monoViewIdRef,
    closeMonoView,
    setSidebarTab,
    setMonoOverviewTab,
    setMonoOverviewDocument,
    setMonoOverviewOpen,
    setMonoShownSession,
    setMonoShownSessionFocused,
    setProjectTerminalFocused,
    setComposerFocused,
  });

  const {
    sessionReminders,
    dismissNoticesForContinuedSession,
    onInboxCardDismiss,
    onLinkedWorkItemUpdateCardDismiss,
    onNoteCardDismiss,
  } = useReminderNotices({
    t,
    sessionsRef,
    sessions,
    ensureOpenSession,
    onSelectHistorySession,
    closeFilePicker,
    setSearchViewOpen,
    setInboxViewOpen,
    setNotesViewOpen,
    setAutomationsViewOpen,
    setSettingsOpen,
    setSidebarTab,
    setProjectCwd,
    setRecents,
    setSessions,
    setLinkedWorkItemUpdateCard,
  });

  const { onPlaceSessionOnPane, onPlaceTabOnPane } = useWorkspacePanePlacement({
    tabsRef,
    sessionsRef,
    projectCwdRef,
    lastPersisted,
    tabCloseScope,
    ensureOpenSession,
    forgetHarnessSession,
    setSessions,
    setTabs,
    setActiveTabId,
    setProjectTerminalFocused,
    setComposerFocused,
  });
  const { checkOpenWorktreeFiles, onCheckWorktreeRemoval, onRemoveWorktree } =
    useWorktreeRemoval({
      t,
      sessionsRef,
      tabsRef,
      projectTerminalsRef,
      projectCwdRef,
      removingWorktreePaths,
      switchingWorktrees,
      removingSessionIds,
      pendingPersist,
      lastPersisted,
      setSessions,
      setHistory,
      setStoredLinkedSessions,
      setProjectCwd,
      setRecents,
      invalidateLoadedSession,
      stopSessionForRemoval,
    });

  const deleteDialog = useSessionDeleteDialogState({
    sessionsRef,
    history,
    sidebarCwd,
    removingSessionIds,
    switchingWorktrees,
  });

  return {
    ...state,
    lastMonoIdRef,
    onOpenMono,
    onToggleMono,
    onCreateMono,
    onResetMono,
    onToggleMonoOverview,
    onSelectHistorySession,
    onRenameHistorySession,
    onPlaceSessionInFolder,
    onOpenMonoLaunchedSession,
    showMonoLaunchedSession,
    onOpenMonoSession,
    sessionReminders,
    dismissNoticesForContinuedSession,
    onInboxCardDismiss,
    onLinkedWorkItemUpdateCardDismiss,
    onNoteCardDismiss,
    onPlaceSessionOnPane,
    onPlaceTabOnPane,
    checkOpenWorktreeFiles,
    onCheckWorktreeRemoval,
    onRemoveWorktree,
    deleteDialog,
  };
}


export type WorkspaceSessionSurfacesState = ReturnType<typeof useWorkspaceSessionSurfaces>;
