import { useLocale } from "../../shared/lib/locale";
import type { SessionSummary } from "../../features/sessions/data/sessionStore";
import type { SessionFolder } from "../../features/sessions/model/sessionFolders";
import { saveSessionFolders } from "../../features/sessions/model/sessionFolders";
import { useSidebarSessionFolders } from "./useSidebarSessionFolders";
import { useSidebarListEffects } from "./useSidebarListEffects";
import { useSidebarSessionSelection } from "./useSidebarSessionSelection";
import { useSidebarSessionState } from "./useSidebarSessionState";
import { useSidebarSessionModel } from "./useSidebarSessionModel";
import { useSidebarChrome } from "./useSidebarChrome";
import { useSidebarPanes } from "./useSidebarPanes";
import { useSidebarSessionMenu } from "./useSidebarSessionMenu";
import { useSidebarSessionActions } from "./useSidebarSessionActions";
import {
  EMPTY_LINKED_SESSION_UPDATES,
  EMPTY_LIVE_AGENTS,
  EMPTY_OPEN_SESSIONS,
  EMPTY_RECENTS,
  EMPTY_REMINDERS,
  type SidebarProps,
} from "./SidebarProps";

export type SidebarRemote = {
  remoteProject: boolean;
  machineConnected: boolean;
  remoteLoaded: boolean;
  projectSessions: SessionSummary[];
  busySessionIds: Set<string>;
  approvalSessionIds: Set<string>;
  activeListedSessionId?: string;
  gitRoot: string;
  onSelectSession: (sessionId: string) => void;
  onPrefetchSession?: SidebarProps["onPrefetchSession"];
  onPlaceSessionOnPane?: SidebarProps["onPlaceSessionOnPane"];
  onRenameSession?: SidebarProps["onRenameSession"];
  onArchiveSession?: SidebarProps["onArchiveSession"];
  onArchiveSessions?: SidebarProps["onArchiveSessions"];
  onPinSession?: SidebarProps["onPinSession"];
  onPinSessions?: SidebarProps["onPinSessions"];
  onSetSessionLinkedWorkItem?: SidebarProps["onSetSessionLinkedWorkItem"];
  onDeleteSession?: SidebarProps["onDeleteSession"];
  onDeleteSessions?: SidebarProps["onDeleteSessions"];
};

/**
 * The sidebar controller: the same props and local state the old single
 * component held, split into small hooks and returned as one runtime object.
 * Components read it through the sidebar context instead of prop drilling.
 */
export function useSidebarController(
  props: SidebarProps,
  remote: SidebarRemote,
) {
  const { t } = useLocale();
  const {
    cwd,
    explorerRootLabel,
    sessions,
    status,
    pending,
    onSessionNavigationOrder,
    openSessions = EMPTY_OPEN_SESSIONS,
    reminders = EMPTY_REMINDERS,
    onSetReminders,
    onCancelReminders,
    tab,
    searchFocusToken = 0,
    canGoBack = false,
    canGoForward = false,
    recents = EMPTY_RECENTS,
    liveAgents = EMPTY_LIVE_AGENTS,
    onNew,
    onOpenInboxItem,
    searchActive = false,
    inboxActive = false,
    notesActive = false,
    automationsActive = false,
    notesEnabled = true,
    compactProjectRail = true,
    titleBarAbove = false,
    inset = false,
    rightPanel,
    inboxUnseen = false,
    linkedSessionUpdateIds = EMPTY_LINKED_SESSION_UPDATES,
    settingsOpen = false,
    settingsSection = "general",
    updateNotice = null,
    monoViewActive = false,
  } = props;

  const pendingFirstLoad = remote.remoteProject
    ? remote.machineConnected &&
      !remote.remoteLoaded &&
      remote.projectSessions.length === 0
    : pending && sessions.length === 0;

  const state = useSidebarSessionState({
    cwd,
    tab,
    busySessionIds: props.busySessionIds,
    activeSessionId: props.activeSessionId,
    unseenFinishedIds: props.unseenFinishedIds,
  });
  const model = useSidebarSessionModel({
    cwd,
    inset,
    t,
    state,
    projectSessions: remote.projectSessions,
    openSessions,
    reminders,
    remoteProject: remote.remoteProject,
    activeListedSessionId: remote.activeListedSessionId,
    busySessionIds: remote.busySessionIds,
    approvalSessionIds: remote.approvalSessionIds,
    onSessionNavigationOrder,
  });
  const chrome = useSidebarChrome({
    props,
    model,
    pendingFirstLoad,
    activeListedSessionId: remote.activeListedSessionId,
  });
  const panes = useSidebarPanes({
    gitRoot: remote.gitRoot,
    activeSessionId: props.activeSessionId,
    remoteProject: remote.remoteProject,
    inset,
    inProject: chrome.inProject,
    tab,
    panelOpen: chrome.panelOpen,
    explorerRootLabel,
    rightPanel,
  });

  useSidebarListEffects({
    sessionListKey: model.sessionListKey,
    tab,
    hasMoreSessions: model.hasMoreSessions,
    shownUngroupedCount: model.shownUngroupedCount,
    sessionsScrollRef: state.sessionsScrollRef,
    loadMoreRef: state.loadMoreRef,
    setSessionListLimit: state.setSessionListLimit,
    setFilterMenu: state.setFilterMenu,
    setSearchQuery: state.setSearchQuery,
  });

  useSidebarSessionFolders({
    cwd,
    projectSessions: remote.projectSessions,
    openSessions,
    activeListedSessionId: remote.activeListedSessionId,
    activeSessionId: props.activeSessionId,
    pending,
    status,
    remoteProject: remote.remoteProject,
    remoteLoaded: remote.remoteLoaded,
    sessionFolders: state.sessionFolders,
    setSessionFolders: state.setSessionFolders,
    setPinnedSessionsCollapsed: state.setPinnedSessionsCollapsed,
    setReminderSessionsCollapsed: state.setReminderSessionsCollapsed,
    setRenamingFolderId: state.setRenamingFolderId,
    setFolderMenu: state.setFolderMenu,
    setSessionDrop: state.setSessionDrop,
    pendingFolderSessionIds: state.pendingFolderSessionIds,
  });

  const commitSessionFolders = (next: SessionFolder[]) => {
    state.setSessionFolders(next);
    saveSessionFolders(cwd, next);
  };

  const selection = useSidebarSessionSelection({
    tab,
    cwd,
    entries: model.sessionListEntries,
    searchNarrowed: model.searchNarrowed,
    sessionNavigationKey: model.sessionNavigationKey,
    activeListedSessionId: remote.activeListedSessionId,
    onSelectSession: remote.onSelectSession,
    setSessionMenu: state.setSessionMenu,
    closeDrawer: () => chrome.setDrawerOpen(false),
  });

  const menu = useSidebarSessionMenu({
    cwd,
    reminders,
    t,
    state,
    model,
    selectedSessionIds: selection.selectedSessionIds,
    setSelectedSessionIds: selection.setSelectedSessionIds,
    contextSelectionRef: selection.contextSelectionRef,
    selectionAnchorRef: selection.selectionAnchorRef,
    commitSessionFolders,
    onRenameSession: remote.onRenameSession,
    onArchiveSession: remote.onArchiveSession,
    onArchiveSessions: remote.onArchiveSessions,
    onPinSession: remote.onPinSession,
    onPinSessions: remote.onPinSessions,
    onSetSessionLinkedWorkItem: remote.onSetSessionLinkedWorkItem,
    onSetReminders,
    onCancelReminders,
    onDeleteSession: remote.onDeleteSession,
    onDeleteSessions: remote.onDeleteSessions,
  });

  const actions = useSidebarSessionActions({
    cwd,
    onNew,
    state,
    commitSessionFolders,
    onSessionCardSelect: selection.onSessionCardSelect,
    onSessionContextMenu: menu.onSessionContextMenu,
    onOpenInboxItem,
    onPrefetchSession: remote.onPrefetchSession,
    onPlaceSessionOnPane: remote.onPlaceSessionOnPane,
    onArchiveSession: remote.onArchiveSession,
    onDeleteSession: remote.onDeleteSession,
  });

  return {
    ...props,
    ...remote,
    ...state,
    ...model,
    ...chrome,
    ...panes,
    ...selection,
    ...menu,
    ...actions,
    commitSessionFolders,
    pendingFirstLoad,
    recents,
    liveAgents,
    linkedSessionUpdateIds,
    notesEnabled,
    canGoBack,
    canGoForward,
    searchFocusToken,
    inboxUnseen,
    inset,
    titleBarAbove,
    compactProjectRail,
    settingsOpen,
    settingsSection,
    updateNotice,
    monoViewActive,
    searchActive,
    inboxActive,
    notesActive,
    automationsActive,
  };
}

export type SidebarRuntime = ReturnType<typeof useSidebarController>;
