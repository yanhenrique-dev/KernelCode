import { confirmAction, showError } from "../../shared/lib/dialogs";
import { useNow } from "../../shared/lib/useNow";
import { LIST_PAGE_SIZE } from "../../shared/lib/listWindow";
import { useLocale } from "../../shared/lib/locale";
import {
  type WorktreeFocus,
  inWorktreeFocus,
  useWorktreeFocus,
} from "../../features/source-control/model/worktreeFocus";
import type { ProjectMenuFlyout } from "../../features/source-control/ui/SidebarWorktreeSwitcher";
import {
  CurrentProjectIcon,
  useProjectLabel,
} from "../../features/projects/ui/CurrentProjectIcon";
import {
  Inbox,
  ListFilter,
  Search,
  StickyNote,
  Zap,
} from "../../shared/ui/icons";
import { createPortal } from "react-dom";
import { useSidebarSurfaces } from "./useSidebarSurfaces";
import { useSidebarSpaces } from "./useSidebarSpaces";
import {
  groupStartedSessions,
  NO_STARTED_SESSIONS,
  startedSessionCaller,
} from "./startedSessions";

import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type MouseEvent as ReactMouseEvent,
} from "react";
import {
  loadSidebarTabOrder,
  saveSidebarTabOrder,
  loadRightPanelTabOrder,
  saveRightPanelTabOrder,
  type RightPanelTab,
  type SidebarTabId,
} from "../../features/settings/model/appearance";
import {
  type GitFileDiffKind,
  type GitHistoryCommit,
} from "../../platform/tauri/fs";
import { MOD } from "../../platform/tauri/platform";
import type { OpenFileFn } from "../../features/search/model/search";
import { sessionDisplayTitle } from "../../features/sessions/model/session";
import { nextUnseenFinishedSessions } from "../../features/sessions/model/sessionDone";
import { orderedSessionActionIds } from "../../features/sessions/model/sessionSelection";
import type { PaneEdge } from "../../features/workspace/model/layout";
import { LAYER } from "../../shared/lib/layers";
import { useBackgroundShells } from "../../features/sessions/ui/useBackgroundShells";
import { useSessionShellHistory } from "../../features/sessions/ui/useSessionShellHistory";
import { isShellRunning } from "../../features/sessions/model/backgroundShells";
import {
  addSessionToFolder,
  applySessionListDrop,
  folderContaining,
  loadPinnedSessionsCollapsed,
  loadReminderSessionsCollapsed,
  loadSessionFolders,
  mergeFolderSessionSummaries,
  reorderSessionFolders,
  savePinnedSessionsCollapsed,
  saveReminderSessionsCollapsed,
  saveSessionFolders,
  setFolderCollapsed,
  type SessionFolder,
  type SessionListDropTarget,
} from "../../features/sessions/model/sessionFolders";
import {
  harnessesInSessions,
  hasActiveSessionFilters,
  loadSessionSidebarFilters,
  saveSessionSidebarFilters,
  type SessionSidebarFilters,
} from "../../features/sessions/model/sessionFilters";
import type {
  HarnessId,
  LinkedWorkItem,
} from "../../features/sessions/model/session";
import type { LiveAgent } from "../../features/sessions/model/liveAgents";
import type { SessionSummary } from "../../features/sessions/data/sessionStore";
import {
  type SettingsSectionId,
} from "../../features/settings/model/settings";
import type { InstalledUpdate } from "../../shared/lib/updateNotice";
import { useDragResize } from "../../shared/hooks/useDragResize";
import { useGitFileStatuses } from "../../features/source-control/hooks/useGitFileStatuses";
import { useLockOverscroll } from "../../shared/hooks/useLockOverscroll";
import { useProjectDiffStats } from "../../features/source-control/hooks/useProjectDiffStats";
import { useSortable } from "../../shared/hooks/useSortable";
import { useAnimatedReorder } from "../../shared/hooks/useAnimatedReorder";
import {
  collectRailProjects,
  looksLikeProject,
  isRemoteProjectPath,
  type RecentProject,
} from "../../features/projects/model/recents";
import type { ExplorerMenuItem } from "../../features/files/ui/ExplorerMenu";
import { useSidebarSessionFolders } from "./useSidebarSessionFolders";
import { useSidebarListEffects } from "./useSidebarListEffects";
import { SidebarFooter } from "./SidebarFooter";
import { SidebarHeader } from "./SidebarHeader";
import { SidebarRails } from "./SidebarRails";
import { SidebarOverlays } from "./SidebarOverlays";
import { SidebarSessionList } from "./SidebarSessionList";
import {
  SidebarNoProject,
  SidebarSessionsPlaceholder,
} from "./SidebarSessionStates";
import { SidebarWorkspaceHeader } from "./SidebarWorkspaceHeader";
import {
  SidebarChangesPane,
  SidebarFilesPane,
  SidebarGraphPane,
  SidebarTasksPane,
} from "./SidebarPanes";
import { useSidebarSessionSelection } from "./useSidebarSessionSelection";
import type { SessionInsertMotion } from "./SidebarSessionRow";
import { projectPathBusy } from "./projectPathBusy";
import {
  readSidebarWidth,
  rememberSidebarWidth,
} from "./sidebarWidthMemory";
import { RightPanel } from "./SidebarRightPanel";
import {
  SessionsHeaderButton,
  SidebarNavList,
  SidebarSectionLabel,
} from "./SidebarNavigation";

import { takeProjectStep } from "./projectStep";
import { remoteSessionSignals, remoteSessionSummary } from "./remoteSidebarSessions";
import { useSessionCardActions } from "./useSessionCardActions";
import {
  buildSidebarSessionList,
  filterSidebarSessions,
} from "./sidebarSessionList";
import { buildSessionMenuItems } from "./sessionMenuItems";
import { useSidebarMenuActions } from "./useSidebarMenuActions";
import {
  pickerProjects,
  ProjectPickerPopover,
} from "../../features/projects/ui/SearchableProjectPicker";
import { useProjectMenu } from "./useProjectMenu";
import type { SessionReminder } from "../../features/sessions/model/sessionReminders";
import {
  isMonoSession,
  monosSnapshot,
  subscribeMonos,
} from "../../features/monos/model/mono";
import { isHabitRun } from "../../features/monos/model/monoHabits";
import {
  MonoRailSection,
  type MonoRailProps,
} from "./MonoRailSection";
import {
  refreshRemoteProjectSessions,
  remoteRequest,
  remotePendingWorktree,
  remoteSessionFor,
  useRemoteProjectSessions,
} from "../../features/connections/model/connections";
import {
  parseRemotePath,
  remotePath,
  remoteProjectFor,
} from "../../features/connections/model/remoteProjects";

const MIN_WIDTH = 260;
/** The inset sidebar's one-line rows stay legible narrower. */
const INSET_MIN_WIDTH = 200;
const MAX_WIDTH = 560;
const DEFAULT_WIDTH = 260;

/** Stable empty defaults: a fresh array or Set each render invalidates memos. */
const EMPTY_OPEN_SESSIONS: readonly SessionSummary[] = [];
const EMPTY_REMINDERS: readonly SessionReminder[] = [];
const EMPTY_RECENTS: RecentProject[] = [];
const EMPTY_LIVE_AGENTS: LiveAgent[] = [];
const EMPTY_LINKED_SESSION_UPDATES: ReadonlySet<string> = new Set();

/** Width the session filters popover is positioned against. */
const SESSION_FILTER_MENU_WIDTH = 228;

type SidebarTab = SidebarTabId;

type Props = {
  cwd: string;
  /** Working copy for Changes / explorer git. Falls back to `cwd`. */
  gitCwd?: string;
  /** Branch identity shown for a worktree whose folder has a temporary name. */
  explorerRootLabel?: string;
  /** Open tabs per worktree path key, for the worktree switcher. */
  worktreeTabStats?: ReadonlyMap<string, { tabs: number; busy: boolean }>;
  onSelectWorkspace?: (focus?: WorktreeFocus) => void;
  workspaceSwitchPending?: boolean;
  workspaceSwitchError?: string;
  open: boolean;
  sessions: SessionSummary[];
  busySessionIds: Set<string>;
  approvalSessionIds: Set<string>;
  activeSessionId?: string;
  /** Open tabs, including blank ones not yet in history. */
  openSessions?: readonly SessionSummary[];
  status: "idle" | "error";
  /** First listing for this project has not arrived yet. */
  pending: boolean;
  onSelectSession: (sessionId: string) => void;
  onSelectRemoteSession?: (project: string, sessionId: string) => void;
  onRemoteSessionDeleted?: (sessionId: string) => void;
  onSessionNavigationOrder?: (ids: readonly string[]) => void;
  onPrefetchSession?: (sessionId: string) => void;
  onPlaceSessionOnPane?: (
    sessionId: string,
    targetId: string,
    edge: PaneEdge,
  ) => void;
  onRenameSession?: (sessionId: string, title: string) => void;
  onArchiveSession?: (sessionId: string, archived: boolean) => void;
  onArchiveSessions?: (
    sessionIds: readonly string[],
    archived: boolean,
  ) => void;
  onPinSession?: (sessionId: string, pinned: boolean) => void;
  onPinSessions?: (sessionIds: readonly string[], pinned: boolean) => void;
  onSetSessionLinkedWorkItem?: (
    sessionId: string,
    item: LinkedWorkItem | undefined,
  ) => void;
  reminders?: readonly SessionReminder[];
  onSetReminders?: (sessionIds: readonly string[], dueAt: number) => void;
  onCancelReminders?: (sessionIds: readonly string[]) => void;
  onDeleteSession?: (sessionId: string) => void;
  onDeleteSessions?: (sessionIds: readonly string[]) => void;
  onOpenFile: OpenFileFn;
  onOpenTerminal?: (cwd: string) => void;
  onFileMoved?: (from: string, to: string) => void;
  onFileDeleted?: (path: string) => void;
  tab: SidebarTab;
  onTabChange: (tab: SidebarTab) => void;
  filesSearchOpen: boolean;
  onFilesSearchOpenChange: (open: boolean) => void;
  onOpenFilesSearch?: () => void;
  searchFocusToken?: number;
  canGoBack?: boolean;
  canGoForward?: boolean;
  onGoBack?: () => void;
  onGoForward?: () => void;
  onOpenDiff?: (path: string, kind?: GitFileDiffKind, pin?: boolean) => void;
  onOpenAllChanges?: (kind: GitFileDiffKind) => void;
  onOpenCommit?: (commit: GitHistoryCommit, pin?: boolean) => void;
  selectedDiffPath?: string;
  selectedDiffKind?: GitFileDiffKind;
  selectedCommitSha?: string;
  textHarness?: HarnessId;
  recents?: RecentProject[];
  busyProjectPaths?: Iterable<string>;
  liveAgents?: LiveAgent[];
  onSelectAgent?: (sessionId: string) => void;
  onSelectProject?: (path: string) => void;
  onOpenProject?: () => void;
  onRemoveProject?: (path: string, options: { purgeData: boolean }) => void;
  onNew?: () => string | void;
  onNewTerminal?: () => void;
  onSearch?: () => void;
  onOpenInbox?: () => void;
  onOpenInboxItem?: (item: LinkedWorkItem, sessionId: string) => void;
  onOpenNotes?: () => void;
  onOpenAutomations?: () => void;
  onGoToFile?: () => void;
  searchActive?: boolean;
  inboxActive?: boolean;
  notesActive?: boolean;
  automationsActive?: boolean;
  notesEnabled?: boolean;
  onToggleProjectRail?: () => void;
  projectRailOpen?: boolean;
  compactProjectRail?: boolean;
  titleBarAbove?: boolean;
  /**
   * The inset layout sets the sidebar on the window's outer glass, beside its
   * card. Its header menu switches projects, so the rail only shows to carry
   * the settings navigation.
   */
  inset?: boolean;
  /**
   * Inset layout: Explorer, Changes and Graph render into this panel beside the
   * card, and the sidebar keeps to the sessions.
   */
  rightPanel?: {
    host: HTMLElement | null;
    open: boolean;
    tab: RightPanelTab;
    onTabChange: (tab: RightPanelTab) => void;
  };
  unseenFinishedIds?: Set<string>;
  inboxUnseen?: boolean;
  /** Linked GitHub work changed after the session last advanced. */
  linkedSessionUpdateIds?: ReadonlySet<string>;
  settingsOpen?: boolean;
  settingsSection?: SettingsSectionId;
  onOpenSettings?: () => void;
  onOpenNotificationSettings?: (projectPath?: string) => void;
  onSelectSettingsSection?: (section: SettingsSectionId) => void;
  onCloseSettings?: () => void;
  updateNotice?: InstalledUpdate | null;
  onOpenWhatsNew?: (version: string) => void;
  onDismissUpdate?: () => void;
  /** The Monos on the rail; absent while Monos are off. */
  monos?: MonoRailProps;
  /** A Mono fills the main area, which has no project sidebar. */
  monoViewActive?: boolean;
};

function SidebarComponent({
  cwd,
  gitCwd,
  explorerRootLabel,
  worktreeTabStats,
  onSelectWorkspace,
  workspaceSwitchPending,
  workspaceSwitchError,
  open,
  sessions,
  busySessionIds,
  approvalSessionIds,
  activeSessionId,
  openSessions = EMPTY_OPEN_SESSIONS,
  status,
  pending,
  onSelectSession: onSelectLocalSession,
  onSelectRemoteSession,
  onRemoteSessionDeleted,
  onSessionNavigationOrder,
  onPrefetchSession: onPrefetchLocalSession,
  onPlaceSessionOnPane: onPlaceLocalSessionOnPane,
  onRenameSession: onRenameLocalSession,
  onArchiveSession: onArchiveLocalSession,
  onArchiveSessions: onArchiveLocalSessions,
  onPinSession: onPinLocalSession,
  onPinSessions: onPinLocalSessions,
  onSetSessionLinkedWorkItem: onSetLocalSessionLinkedWorkItem,
  reminders = EMPTY_REMINDERS,
  onSetReminders,
  onCancelReminders,
  onDeleteSession: onDeleteLocalSession,
  onDeleteSessions: onDeleteLocalSessions,
  onOpenFile,
  onOpenTerminal,
  onFileMoved,
  onFileDeleted,
  tab: requestedTab,
  onTabChange,
  filesSearchOpen,
  onFilesSearchOpenChange,
  onOpenFilesSearch,
  searchFocusToken = 0,
  canGoBack = false,
  canGoForward = false,
  onGoBack,
  onGoForward,
  onOpenDiff,
  onOpenAllChanges,
  onOpenCommit,
  selectedDiffPath,
  selectedDiffKind,
  selectedCommitSha,
  textHarness,
  recents = EMPTY_RECENTS,
  busyProjectPaths,
  liveAgents = EMPTY_LIVE_AGENTS,
  onSelectAgent,
  onSelectProject,
  onOpenProject,
  onRemoveProject,
  onNew,
  onSearch,
  onOpenInbox,
  onOpenInboxItem,
  onOpenNotes,
  onOpenAutomations,
  onGoToFile,
  searchActive = false,
  inboxActive = false,
  notesActive = false,
  automationsActive = false,
  notesEnabled = true,
  onToggleProjectRail,
  projectRailOpen = true,
  compactProjectRail = true,
  titleBarAbove = false,
  inset = false,
  rightPanel,
  unseenFinishedIds: unseenFinishedIdsProp,
  inboxUnseen = false,
  linkedSessionUpdateIds = EMPTY_LINKED_SESSION_UPDATES,
  settingsOpen = false,
  settingsSection = "general",
  onOpenSettings,
  onOpenNotificationSettings,
  onSelectSettingsSection,
  onCloseSettings,
  updateNotice = null,
  onOpenWhatsNew,
  onDismissUpdate,
  monos,
  monoViewActive = false,
}: Props) {
  const { t } = useLocale();
  const remoteProject = isRemoteProjectPath(cwd);
  const tab: SidebarTabId = requestedTab;
  const remote = useRemoteProjectSessions(cwd, remoteProject);
  const hostProject = remoteProject ? remoteProjectFor(cwd) : undefined;
  const remoteChange = async (
    sessionId: string,
    patch: {
      title?: string;
      archived?: boolean;
      pinned?: boolean;
      linkedWorkItem?: LinkedWorkItem | null;
    },
  ) => {
    if (!remote.machine || !hostProject) {
      void showError(t("shell.sidebar.remote_change_requires_machine"));
      return;
    }
    try {
      await remoteRequest(remote.machine.id, "sessions.update", {
        projectId: hostProject.projectId,
        sessionId,
        ...patch,
      });
      refreshRemoteProjectSessions();
    } catch (error) {
      void showError(`${t("shell.sidebar.update_failed")}\n\n${String(error)}`);
    }
  };
  const remoteDelete = async (sessionIds: readonly string[]) => {
    if (sessionIds.length === 0) return;
    if (!remote.machine || !hostProject) {
      void showError(t("shell.sidebar.remote_delete_requires_machine"));
      return;
    }
    if (
      !(await confirmAction(
        t("shell.sidebar.delete_confirm", {
          conversations:
            sessionIds.length === 1
              ? t("shell.sidebar.delete_confirm_this")
              : t("shell.sidebar.delete_confirm_many", {
                  count: sessionIds.length,
                }),
        }),
      ))
    )
      return;
    try {
      for (const sessionId of sessionIds) {
        await remoteRequest(remote.machine.id, "sessions.delete", {
          projectId: hostProject.projectId,
          sessionId,
        });
        onRemoteSessionDeleted?.(sessionId);
      }
      refreshRemoteProjectSessions();
    } catch (error) {
      void showError(`${t("shell.sidebar.delete_failed")}\n\n${String(error)}`);
      refreshRemoteProjectSessions();
    }
  };
  const onSelectSession = remoteProject
    ? (sessionId: string) => onSelectRemoteSession?.(cwd, sessionId)
    : onSelectLocalSession;
  const onPrefetchSession = remoteProject ? undefined : onPrefetchLocalSession;
  const onPlaceSessionOnPane = remoteProject
    ? undefined
    : onPlaceLocalSessionOnPane;
  const onRenameSession = remoteProject
    ? (sessionId: string, title: string) => {
        void remoteChange(sessionId, { title });
      }
    : onRenameLocalSession;
  const onArchiveSession = remoteProject
    ? (sessionId: string, archived: boolean) => {
        void remoteChange(sessionId, { archived });
      }
    : onArchiveLocalSession;
  const onArchiveSessions = remoteProject
    ? (sessionIds: readonly string[], archived: boolean) => {
        void Promise.all(
          sessionIds.map((id) => remoteChange(id, { archived })),
        );
      }
    : onArchiveLocalSessions;
  const onPinSession = remoteProject
    ? (sessionId: string, pinned: boolean) => {
        void remoteChange(sessionId, { pinned });
      }
    : onPinLocalSession;
  const onPinSessions = remoteProject
    ? (sessionIds: readonly string[], pinned: boolean) => {
        void Promise.all(sessionIds.map((id) => remoteChange(id, { pinned })));
      }
    : onPinLocalSessions;
  const onDeleteSession = remoteProject
    ? (sessionId: string) => {
        void remoteDelete([sessionId]);
      }
    : onDeleteLocalSession;
  const onDeleteSessions = remoteProject
    ? (sessionIds: readonly string[]) => {
        void remoteDelete(sessionIds);
      }
    : onDeleteLocalSessions;
  const onSetSessionLinkedWorkItem = remoteProject
    ? (sessionId: string, item: LinkedWorkItem | undefined) => {
        void remoteChange(sessionId, { linkedWorkItem: item ?? null });
      }
    : onSetLocalSessionLinkedWorkItem;
  const activeRemoteId = activeSessionId
    ? remoteSessionFor(activeSessionId)
    : undefined;
  const activeListedSessionId = remoteProject
    ? activeRemoteId
    : activeSessionId;
  const remoteSignals = useMemo(
    () => (remoteProject ? remoteSessionSignals(remote.sessions) : undefined),
    [remoteProject, remote.sessions],
  );
  const listedBusySessionIds = remoteSignals?.busySessionIds ?? busySessionIds;
  const listedApprovalSessionIds =
    remoteSignals?.approvalSessionIds ?? approvalSessionIds;
  const projectSessions: SessionSummary[] = useMemo(
    () =>
      remoteProject
        ? remote.sessions.map((session) => remoteSessionSummary(session, cwd))
        : sessions,
    [remoteProject, remote.sessions, sessions, cwd],
  );
  const remoteExecutionCwd =
    remote.sessions.find((session) => session.id === activeRemoteId)?.cwd ??
    (activeSessionId ? remotePendingWorktree(activeSessionId) : undefined) ??
    (remoteProject && gitCwd && gitCwd !== cwd
      ? (parseRemotePath(gitCwd)?.hostPath ?? gitCwd)
      : undefined) ??
    undefined;
  const gitRoot =
    remoteProject && hostProject
      ? remotePath(
          hostProject.environmentId,
          remoteExecutionCwd ?? hostProject.cwd,
        )
      : gitCwd || cwd;
  // Shell tasks live in the project, so the right panel reads them once for
  // the whole sidebar and keeps them while the panel is closed.
  const shellTasksEnabled = !remoteProject && inset;
  const shellTasks = useBackgroundShells(
    shellTasksEnabled ? gitRoot : null,
    shellTasksEnabled,
  );
  const minWidth = inset ? INSET_MIN_WIDTH : MIN_WIDTH;
  const resize = useDragResize({
    min: minWidth,
    max: () => Math.min(MAX_WIDTH, Math.floor(window.innerWidth * 0.5)),
    defaultWidth: DEFAULT_WIDTH,
    initial: readSidebarWidth(DEFAULT_WIDTH),
    onCommit: (next) => {
      rememberSidebarWidth(next);
    },
  });
  const { setPaneWidth: setSidebarWidth, setPaneRef } = resize;
  const railSharedWidth = useMemo(
    () => ({
      width: resize.width,
      min: minWidth,
      max: () => Math.min(MAX_WIDTH, Math.floor(window.innerWidth * 0.5)),
      onCommit: (next: number) => {
        rememberSidebarWidth(next);
        setSidebarWidth(next);
      },
    }),
    [resize.width, minWidth, setSidebarWidth],
  );
  const [tabOrder, setTabOrder] = useState<SidebarTab[]>(loadSidebarTabOrder);
  const [rightTabOrder, setRightTabOrder] =
    useState<RightPanelTab[]>(loadRightPanelTabOrder);
  const now = useNow(30_000, tab === "sessions");
  const sessionsLock = useLockOverscroll<HTMLDivElement>();
  const sessionsScrollRef = useRef<HTMLDivElement>(null);
  const [sessionMenu, setSessionMenu] = useState<{
    x: number;
    y: number;
    sessionId: string;
  } | null>(null);
  const [linkingSession, setLinkingSession] = useState<SessionSummary | null>(
    null,
  );
  const [folderMenu, setFolderMenu] = useState<{
    x: number;
    y: number;
    folderId: string;
  } | null>(null);
  const [renamingSessionId, setRenamingSessionId] = useState<string | null>(
    null,
  );
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [sessionFolders, setSessionFolders] = useState<SessionFolder[]>(() =>
    loadSessionFolders(cwd),
  );
  const [pinnedSessionsCollapsed, setPinnedSessionsCollapsed] = useState(() =>
    loadPinnedSessionsCollapsed(cwd),
  );
  const [reminderSessionsCollapsed, setReminderSessionsCollapsed] = useState(
    () => loadReminderSessionsCollapsed(cwd),
  );
  const [sessionDrop, setSessionDrop] = useState<SessionListDropTarget | null>(
    null,
  );
  const [sessionFilters, setSessionFilters] = useState(
    loadSessionSidebarFilters,
  );
  const [filterMenu, setFilterMenu] = useState<{ x: number; y: number } | null>(
    null,
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [sessionListLimit, setSessionListLimit] = useState(LIST_PAGE_SIZE);
  const loadMoreRef = useRef<HTMLLIElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const pendingFolderSessionIds = useRef(new Set<string>());
  const busyIdsRef = useRef(busySessionIds);
  const focusedSessionIdRef = useRef(activeSessionId);
  const unseenFinishedLocalRef = useRef<Set<string>>(new Set());
  if (
    busyIdsRef.current !== busySessionIds ||
    focusedSessionIdRef.current !== activeSessionId
  ) {
    unseenFinishedLocalRef.current = nextUnseenFinishedSessions({
      previousBusyIds: busyIdsRef.current,
      busyIds: busySessionIds,
      previousUnseenIds: unseenFinishedLocalRef.current,
      focusedSessionId: activeSessionId,
    });
    busyIdsRef.current = busySessionIds;
    focusedSessionIdRef.current = activeSessionId;
  }
  const unseenFinishedIds =
    unseenFinishedIdsProp ?? unseenFinishedLocalRef.current;
  // Revisits render straight from cache, so this is only ever true the first
  // time a project is opened.
  const pendingFirstLoad = remoteProject
    ? !!remote.machine && !remote.loaded && projectSessions.length === 0
    : pending && sessions.length === 0;
  const worktreeFocus = useWorktreeFocus(cwd);
  const focusedWorktree = remoteProject ? undefined : worktreeFocus;
  useSyncExternalStore(subscribeMonos, monosSnapshot);
  const listableSessions = useMemo(
    () =>
      mergeFolderSessionSummaries(
        projectSessions,
        remoteProject ? EMPTY_OPEN_SESSIONS : openSessions,
        sessionFolders,
      ).filter(
        (session) =>
          !isMonoSession(session.id) &&
          !("ephemeral" in session && session.ephemeral) &&
          !isHabitRun(session.id) &&
          !session.orchestrationLeadId &&
          inWorktreeFocus(session, focusedWorktree),
      ),
    [projectSessions, remoteProject, openSessions, sessionFolders, focusedWorktree],
  );
  // Sessions saved hidden still show when a listed session started them:
  // /operator launches were once hidden like a Mono's by mistake. A Mono's
  // chat is never listed, so its hidden launches stay hidden.
  const shownSessionIds = useMemo(
    () =>
      new Set(
        listableSessions
          .filter((session) => !session.sidebarHidden)
          .map((session) => session.id),
      ),
    [listableSessions],
  );
  const listedSessions = useMemo(
    () =>
      listableSessions.filter(
        (session) =>
          !session.sidebarHidden ||
          !!startedSessionCaller(session.id, shownSessionIds),
      ),
    [listableSessions, shownSessionIds],
  );
  const visibleSessions = useMemo(
    () =>
      filterSidebarSessions({
        listedSessions,
        filters: sessionFilters,
        query: searchQuery,
        now,
        busySessionIds: listedBusySessionIds,
        approvalSessionIds: listedApprovalSessionIds,
        unseenFinishedIds,
        t,
      }),
    [
      listedSessions,
      sessionFilters,
      searchQuery,
      now,
      listedBusySessionIds,
      listedApprovalSessionIds,
      unseenFinishedIds,
      t,
    ],
  );
  // The inset list hangs the sessions an /operator thread started under it,
  // like an orchestrator's agents, rather than listing them on their own.
  const startedSessions = useMemo(
    () => (inset ? groupStartedSessions(visibleSessions) : NO_STARTED_SESSIONS),
    [inset, visibleSessions],
  );
  // Launches the sidebar has already shown for this project. Anything newer
  // grows in under its caller; what is there when a project opens does not.
  const knownStarted = useRef<{ cwd: string; ids: Set<string> } | null>(null);
  if (!knownStarted.current || knownStarted.current.cwd !== cwd)
    knownStarted.current = { cwd, ids: new Set(startedSessions.childIds) };
  const knownStartedIds = knownStarted.current?.ids;
  const freshStarted = new Set(
    [...startedSessions.childIds].filter((id) => !knownStartedIds?.has(id)),
  );
  useEffect(() => {
    for (const id of freshStarted) knownStarted.current?.ids.add(id);
  });
  const listedVisibleSessions = useMemo(
    () =>
      startedSessions.childIds.size
        ? visibleSessions.filter(
            (session) => !startedSessions.childIds.has(session.id),
          )
        : visibleSessions,
    [startedSessions, visibleSessions],
  );
  const filtersActive = hasActiveSessionFilters(sessionFilters);
  const searchNarrowed = Boolean(searchQuery.trim());
  // Summaries for the whole project stay in `sessions` so filters still work.
  // Folders sit above the ungrouped list. Only a page of ungrouped cards
  // mounts; the sentinel below asks for the next page.
  const reminderIds = useMemo(
    () => new Set(reminders.map((reminder) => reminder.sessionId)),
    [reminders],
  );
  const reminderGroup = useMemo(
    () => ({
      sessionIds: [...reminders]
        .sort((a, b) => a.dueAt - b.dueAt)
        .map((reminder) => reminder.sessionId),
      collapsed: reminderSessionsCollapsed,
    }),
    [reminders, reminderSessionsCollapsed],
  );
  const {
    shownUngroupedCount,
    sessionListEntries,
    firstLooseSessionIndex,
    firstGroupIndex,
    groupFollows,
    looseSessionLabels,
    sessionNavigationIds,
    hasMoreSessions,
  } = useMemo(
    () =>
      buildSidebarSessionList({
        listedVisibleSessions,
        sessionFolders,
        sessionListLimit,
        activeListedSessionId,
        pinnedSessionsCollapsed,
        reminderIds,
        reminderGroup,
        inset,
        now,
        searchNarrowed,
        t,
      }),
    [
      listedVisibleSessions,
      sessionFolders,
      sessionListLimit,
      activeListedSessionId,
      pinnedSessionsCollapsed,
      reminderIds,
      reminderGroup,
      inset,
      now,
      searchNarrowed,
      t,
    ],
  );
  const sessionNavigationKey = sessionNavigationIds.join("\0");
  useEffect(() => {
    onSessionNavigationOrder?.(sessionNavigationIds);
  }, [onSessionNavigationOrder, sessionNavigationIds]);
  const sessionListKey = `${cwd}\0${sessionFilters.showArchived}\0${sessionFilters.time}\0${sessionFilters.hiddenHarnesses.join(",")}\0${sessionFilters.status.working}\0${sessionFilters.status.needsApproval}\0${sessionFilters.status.done}\0${searchQuery}`;
  const sessionHarnesses = useMemo(
    () => harnessesInSessions(projectSessions),
    [projectSessions],
  );
  const narrowedByUser = searchNarrowed || filtersActive;
  const visibleTabs = useMemo(
    () =>
      tabOrder.filter(
        (itemId): itemId is Exclude<SidebarTab, "inbox"> => itemId !== "inbox",
      ),
    [tabOrder],
  );
  const onReorderTabs = (ids: SidebarTab[]) => {
    const reordered = new Set(ids);
    let index = 0;
    const next = tabOrder.map((itemId) =>
      reordered.has(itemId) ? ids[index++] : itemId,
    );
    setTabOrder(next);
    saveSidebarTabOrder(next);
  };
  const onReorderRightTabs = (tabs: RightPanelTab[]) => {
    setRightTabOrder(tabs);
    saveRightPanelTabOrder(tabs);
  };
  const sortable = useAnimatedReorder(visibleTabs, onReorderTabs);
  const visibleFolderIds = useMemo(
    () =>
      sessionListEntries.flatMap((entry) =>
        entry.kind === "folder" ? [entry.folder.id] : [],
      ),
    [sessionListEntries],
  );
  const folderSortable = useSortable(
    visibleFolderIds,
    (ids) => {
      setSessionFolders((current) => {
        const next = reorderSessionFolders(current, ids);
        if (next === current) return current;
        saveSessionFolders(cwd, next);
        return next;
      });
    },
    { axis: "y" },
  );
  const showProjectRail = Boolean(onSelectProject && onOpenProject);
  // Settings live in the rail slot, so they keep it visible even when the
  // project rail itself is collapsed.
  const railVisible = showProjectRail && (projectRailOpen || settingsOpen);
  // Keep the full rail mounted after its first reveal so reopening does not
  // recreate every project row and restart their Git-stat subscriptions.
  const railMounted = useRef(railVisible);
  if (railVisible) railMounted.current = true;
  const compactRailVisible =
    compactProjectRail && showProjectRail && !railVisible;
  const inProject = looksLikeProject(cwd);
  const showSidebarFooter = !projectRailOpen;
  const otherViewActive =
    searchActive ||
    inboxActive ||
    notesActive ||
    automationsActive ||
    settingsOpen;
  // A remembered Mono sits underneath these views; select it only while visible.
  const railMonos = monos
    ? { ...monos, activeId: otherViewActive ? undefined : monos.activeId }
    : undefined;
  // Likewise the session they cover stays current but isn't shown selected.
  const highlightedSessionId =
    otherViewActive || monoViewActive ? undefined : activeListedSessionId;
  // The inset sidebar holds the links to search, inbox, notes and
  // automations, and lets new users open their first project and Settings.
  // It stays available without a project; only settings take its place.
  // The classic sidebar only has project-scoped tools and sessions.
  const sidebarAvailable = inset
    ? !settingsOpen
    : !otherViewActive && !monoViewActive && inProject;
  const sidebarVisible = open && sidebarAvailable;
  // With the sidebar collapsed beside the compact rail, its tab shortcuts
  // open the sidebar temporarily until the user clicks away.
  const {
    drawerMode,
    setDrawerOpen,
    drawerRef,
    drawerVisible,
    drawerClosing,
    drawerRendered,
    peekRef,
    peekBackdropRef,
    peekClosing,
    peekRendered,
    panelOpen,
  } = useSidebarSurfaces({
    inset,
    open,
    sidebarAvailable,
    compactRailVisible,
  });

  const {
    selectedSessionIds,
    setSelectedSessionIds,
    contextSelectionRef,
    selectionAnchorRef,
    onSessionCardSelect,
  } = useSidebarSessionSelection({
    tab,
    cwd,
    entries: sessionListEntries,
    searchNarrowed,
    sessionNavigationKey,
    activeListedSessionId,
    onSelectSession,
    setSessionMenu,
    closeDrawer: () => setDrawerOpen(false),
  });

  // Keep the hidden explorer intact when a chat tab changes worktrees. Its
  // rows and file icons only need rebuilding when Files is actually shown.
  // The inset layout's project tools follow the right panel rather than the
  // sidebar's own tab.
  const paneHost = inset ? rightPanel : undefined;
  const paneTab: SidebarTab | RightPanelTab | null = paneHost
    ? paneHost.open && inProject
      ? paneHost.tab
      : null
    : tab;
  const panesOpen = paneHost ? paneTab != null : panelOpen;
  // The Tasks tab shows a quiet dot when a command finished while it was
  // closed, so a short run does not pass unnoticed.
  const finishedTaskIds = useMemo(
    () =>
      shellTasks.tasks
        .filter((task) => !isShellRunning(task))
        .map((task) => task.id),
    [shellTasks.tasks],
  );
  const finishedTaskKey = finishedTaskIds.join(",");
  const [seenFinishedTasks, setSeenFinishedTasks] = useState<
    ReadonlySet<string>
  >(() => new Set());
  const unseenFinishedTasks = finishedTaskIds.some(
    (id) => !seenFinishedTasks.has(id),
  );
  useEffect(() => {
    if (paneTab !== "tasks" || finishedTaskKey === "") return;
    setSeenFinishedTasks(new Set(finishedTaskKey.split(",")));
  }, [paneTab, finishedTaskKey]);
  // The tab also lists the session's earlier commands, including the quick
  // ones the running list never sees. Only read while the tab is open.
  const sessionShellHistory = useSessionShellHistory(
    gitRoot,
    activeSessionId ?? null,
    !remoteProject && paneTab === "tasks",
  );
  const explorer = useRef<{ cwd: string; rootLabel?: string } | null>(null);
  if (panesOpen && paneTab === "files") {
    explorer.current = { cwd: gitRoot, rootLabel: explorerRootLabel };
  }
  const gitStatuses = useGitFileStatuses(
    gitRoot,
    panesOpen && paneTab === "files",
  );
  const changeStats = useProjectDiffStats(gitRoot, panesOpen);
  useSidebarListEffects({
    sessionListKey,
    tab,
    hasMoreSessions,
    shownUngroupedCount,
    sessionsScrollRef,
    loadMoreRef,
    setSessionListLimit,
    setFilterMenu,
    setSearchQuery,
  });

  useSidebarSessionFolders({
    cwd,
    projectSessions,
    openSessions,
    activeListedSessionId,
    activeSessionId,
    pending,
    status,
    remoteProject,
    remoteLoaded: remote.loaded,
    sessionFolders,
    setSessionFolders,
    setPinnedSessionsCollapsed,
    setReminderSessionsCollapsed,
    setRenamingFolderId,
    setFolderMenu,
    setSessionDrop,
    pendingFolderSessionIds,
  });

  const commitSessionFolders = (next: SessionFolder[]) => {
    setSessionFolders(next);
    saveSessionFolders(cwd, next);
  };

  const onNewInFolder = (folderId: string) => {
    const sessionId = onNew?.();
    if (!sessionId) return;
    pendingFolderSessionIds.current.add(sessionId);
    setSearchQuery("");
    setSessionFolders((current) => {
      const next = setFolderCollapsed(
        addSessionToFolder(current, folderId, sessionId),
        folderId,
        false,
      );
      saveSessionFolders(cwd, next);
      return next;
    });
  };

  const listedSessionsById = useMemo(
    () => new Map(listedSessions.map((session) => [session.id, session])),
    [listedSessions],
  );
  const menuSessionId = sessionMenu?.sessionId;
  const menuSessionIds = useMemo(
    () =>
      menuSessionId
        ? orderedSessionActionIds(
            menuSessionId,
            selectedSessionIds,
            sessionNavigationIds,
          )
        : [],
    [menuSessionId, selectedSessionIds, sessionNavigationIds],
  );
  const menuSessions = useMemo(
    () =>
      menuSessionIds.flatMap((sessionId) => {
        const session = listedSessionsById.get(sessionId);
        return session ? [session] : [];
      }),
    [menuSessionIds, listedSessionsById],
  );
  const multipleMenuSessions = menuSessionIds.length > 1;
  const menuSessionIdSet = useMemo(
    () => new Set(menuSessionIds),
    [menuSessionIds],
  );
  const menuReminderTimes = useMemo(
    () => [
      ...new Set(
        reminders
          .filter((reminder) => menuSessionIdSet.has(reminder.sessionId))
          .map((reminder) => reminder.dueAt),
      ),
    ],
    [reminders, menuSessionIdSet],
  );
  const allMenuSessionsPinned = useMemo(
    () =>
      menuSessions.length > 0 &&
      menuSessions.every((session) => session.pinned),
    [menuSessions],
  );
  const allMenuSessionsArchived = useMemo(
    () =>
      menuSessions.length > 0 &&
      menuSessions.every((session) => session.archived),
    [menuSessions],
  );
  const menuSessionFolder = useMemo(
    () =>
      menuSessionIds.length === 1
        ? folderContaining(sessionFolders, menuSessionIds[0])
        : undefined,
    [menuSessionIds, sessionFolders],
  );
  const anyMenuSessionFoldered = useMemo(
    () =>
      menuSessionIds.some((sessionId) =>
        sessionFolders.some((folder) => folder.sessionIds.includes(sessionId)),
      ),
    [menuSessionIds, sessionFolders],
  );
  const canRemoveMenuSessionsFromFolders = multipleMenuSessions
    ? anyMenuSessionFoldered
    : !!menuSessionFolder;
  const menuFolder = folderMenu
    ? sessionFolders.find((folder) => folder.id === folderMenu.folderId)
    : undefined;
  const folderMenuItems = useMemo<ExplorerMenuItem[]>(
    () =>
      folderMenu
        ? [
            {
              kind: "item",
              id: "rename",
              label: t("shell.sidebar.rename"),
              shortcut: "F2",
            },
            { kind: "sep" },
            { kind: "item", id: "ungroup", label: t("shell.sidebar.ungroup") },
          ]
        : [],
    [folderMenu, t],
  );
  const sessionMenuItems = sessionMenu
    ? buildSessionMenuItems({
        t,
        menuSessions,
        menuSessionIds,
        multipleMenuSessions,
        allMenuSessionsPinned,
        allMenuSessionsArchived,
        menuReminderTimes,
        canRemoveMenuSessionsFromFolders,
        sessionFolders,
        canCancelReminders: !!onCancelReminders,
        canPin: !!(onPinSession || onPinSessions),
        canRename: !!onRenameSession,
        canLinkWorkItem: !!onSetSessionLinkedWorkItem,
        canSetReminders: !!onSetReminders,
        canArchive: !!(onArchiveSession || onArchiveSessions),
        canDelete: !!(onDeleteSession || onDeleteSessions),
      })
    : [];

  const onSessionContextMenu = (
    sessionId: string,
    e: ReactMouseEvent<HTMLDivElement>,
  ) => {
    e.preventDefault();
    e.stopPropagation();
    contextSelectionRef.current = !selectedSessionIds.has(sessionId);
    if (contextSelectionRef.current) {
      setSelectedSessionIds(new Set([sessionId]));
    }
    setFilterMenu(null);
    setFolderMenu(null);
    setSessionMenu({ x: e.clientX, y: e.clientY, sessionId });
  };

  const closeSessionMenu = useCallback(() => {
    setSessionMenu(null);
    if (!contextSelectionRef.current) return;
    contextSelectionRef.current = false;
    selectionAnchorRef.current = null;
    setSelectedSessionIds(new Set());
  }, [contextSelectionRef, selectionAnchorRef, setSelectedSessionIds]);

  useEffect(() => {
    if (!sessionMenu && !folderMenu && !filterMenu) return;
    const onScroll = () => {
      closeSessionMenu();
      setFolderMenu(null);
      setFilterMenu(null);
    };
    const scrollParent = sessionsScrollRef.current ?? window;
    scrollParent.addEventListener("scroll", onScroll, true);
    return () => scrollParent.removeEventListener("scroll", onScroll, true);
  }, [sessionMenu, folderMenu, filterMenu, closeSessionMenu]);

  const onFolderContextMenu = (
    folderId: string,
    e: ReactMouseEvent<HTMLButtonElement>,
  ) => {
    e.preventDefault();
    e.stopPropagation();
    setFilterMenu(null);
    setSessionMenu(null);
    setFolderMenu({ x: e.clientX, y: e.clientY, folderId });
  };

  const {
    onSessionMenuPick,
    onFolderMenuPick,
    onFolderColorChange,
    onFolderCustomColorChange,
  } = useSidebarMenuActions({
    sessionMenu,
    closeSessionMenu,
    menuSessionIds,
    menuSessions,
    allMenuSessionsArchived,
    allMenuSessionsPinned,
    cwd,
    onCancelReminders,
    onSetReminders,
    setReminderSessionsCollapsed,
    onPinSession,
    onPinSessions,
    setRenamingSessionId,
    setLinkingSession,
    sessionFolders,
    commitSessionFolders,
    setRenamingFolderId,
    onArchiveSession,
    onArchiveSessions,
    onDeleteSession,
    onDeleteSessions,
    folderMenu,
    setFolderMenu,
  });

  const onSessionListDrop = (
    draggedId: string,
    target: SessionListDropTarget,
  ) => {
    const { folders, createdId } = applySessionListDrop(
      sessionFolders,
      draggedId,
      target,
    );
    if (folders === sessionFolders) return;
    commitSessionFolders(folders);
    if (createdId) setRenamingFolderId(createdId);
  };

  const isSessionDrop = (kind: "folder" | "session", id: string) =>
    sessionDrop?.kind === kind && sessionDrop.id === id;

  const cardActions = useSessionCardActions({
    onSessionCardSelect,
    onOpenInboxItem,
    onPrefetchSession,
    onPlaceSessionOnPane,
    onSessionListDrop,
    onSessionContextMenu,
    onArchiveSession,
    setRenamingSessionId,
    onDeleteSession,
  });

  const sessionInsertMotion = useRef<SessionInsertMotion>({
    cwd: "",
    seen: new Set(),
  });
  // Runs after the rows' mount effects: a project's first paint never animates,
  // and rows that mount later (drawer opened, folder expanded) are not new.
  useLayoutEffect(() => {
    const motion = sessionInsertMotion.current;
    motion.cwd = cwd;
    for (const session of listedSessions) motion.seen.add(session.id);
  });

  const sessionTreeProps = {
    highlightedSessionId,
    selectedSessionIds,
    busySessionIds: listedBusySessionIds,
    unseenFinishedIds,
    linkedSessionUpdateIds,
    approvalSessionIds: listedApprovalSessionIds,
    renamingSessionId,
    onRenameSession,
    onCancelRename: () => setRenamingSessionId(null),
    isDropTarget: isSessionDrop,
    inset,
    now,
    remoteProject,
    onOpenInboxItem,
    onPrefetchSession,
    onPlaceSessionOnPane,
    reminderIds,
    onListDropTargetChange: setSessionDrop,
    onArchiveSession,
    onDeleteSession,
    cardActions,
    startedSessions: startedSessions.byParent,
    freshStarted,
  };

  const onSessionFiltersChange = (next: SessionSidebarFilters) => {
    setSessionFilters(next);
    saveSessionSidebarFilters(next);
  };

  const onFilterButtonClick = (event: ReactMouseEvent<HTMLButtonElement>) => {
    if (filterMenu) {
      setFilterMenu(null);
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    setSessionMenu(null);
    setFolderMenu(null);
    setFilterMenu({
      x: rect.right - SESSION_FILTER_MENU_WIDTH,
      y: rect.bottom + 2,
    });
  };

  const sessionSearchInput = (
    <input
      ref={searchInputRef}
      type="text"
      value={searchQuery}
      placeholder={t("shell.sidebar.search_conversations")}
      aria-label={t("shell.search.conversations")}
      spellCheck={false}
      autoComplete="off"
      autoCorrect="off"
      autoCapitalize="off"
      onChange={(event) => setSearchQuery(event.target.value)}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        if (searchQuery) {
          setSearchQuery("");
        }
      }}
      className="h-full w-full min-w-0 bg-transparent py-0 pl-7 pr-2.5 text-[12px] text-content outline-none placeholder:text-content/45"
    />
  );

  const onCompactTabPick = (itemId: SidebarTab) => {
    if (drawerMode) {
      setDrawerOpen(!(drawerVisible && tab === itemId));
    }
    onTabChange(itemId);
  };

  const changeAdditions = changeStats?.additions ?? 0;
  const changeDeletions = changeStats?.deletions ?? 0;
  const hasChanges = (changeStats?.files ?? 0) > 0;
  const hasUnseenFinished = useMemo(
    () =>
      listedSessions.some((session) => unseenFinishedIds.has(session.id)),
    [listedSessions, unseenFinishedIds],
  );
  const hasChangeStats = changeAdditions > 0 || changeDeletions > 0;
  const changesLabel = hasChangeStats
    ? [
        t("git.panel.title"),
        changeAdditions > 0 ? `+${changeAdditions}` : "",
        changeDeletions > 0 ? `-${changeDeletions}` : "",
      ]
        .filter(Boolean)
        .join(" ")
    : t("git.panel.title");

  const projectLabel = useProjectLabel(cwd);
  const [insetInboxMenu, setInsetInboxMenu] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const insetInboxTrigger = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!inset || !panelOpen || !sidebarAvailable) setInsetInboxMenu(null);
  }, [inset, panelOpen, sidebarAvailable]);
  const headerProjectMenu = useProjectMenu({
    onRemoveProject,
    onOpenNotificationSettings,
    onOpen: () => setInsetInboxMenu(null),
    // Only the inset layout uses this menu, and it has no project rail.
    railOptions: false,
  });
  // The inset layout names the project here, with its settings and the
  // project and worktree pickers in a menu below it.
  const headerProject = inset
    ? {
        name: projectLabel,
        icon: (
          <CurrentProjectIcon
            cwd={cwd}
            busy={projectPathBusy(busyProjectPaths, cwd)}
            mascotClassName="size-4"
          />
        ),
        onOpenSettings,
        settingsShortcut: `${MOD},`,
        keepOpen: headerProjectMenu.isActive,
        // The right-click project menu, as a flyout level with its row.
        onOpenProjectSettings: (row: HTMLElement) => {
          const rect = row.getBoundingClientRect();
          headerProjectMenu.open(cwd, rect.right, rect.top - 8, row);
        },
        onContextMenu: (x: number, y: number, trigger: HTMLElement) =>
          headerProjectMenu.open(cwd, x, y, trigger),
        onCloseProjectSettings: headerProjectMenu.close,
        projectSettingsOpen: headerProjectMenu.isOpen,
        renderProjectPicker: onSelectProject
          ? ({ anchor, layer, attributes, onClose }: ProjectMenuFlyout) => (
              <ProjectPickerPopover
                anchor={anchor}
                flyout={{ layer, attributes }}
                projects={pickerProjects(recents, cwd)}
                currentProject={cwd}
                onDismiss={onClose}
                onSelectProject={onSelectProject}
                onOpenProject={onOpenProject}
                onProjectContextMenu={headerProjectMenu.open}
                projectMenuActive={headerProjectMenu.isActive}
              />
            )
          : undefined,
      }
    : undefined;
  const { spaceProjects, slideRefs, projectSwipeRef } = useSidebarSpaces({
    inset,
    cwd,
    recents,
    onSelectProject,
    pendingFirstLoad,
    takeProjectStep,
  });
  const setSidebarRef = useCallback(
    (el: HTMLElement | null) => {
      setPaneRef(el);
      projectSwipeRef(el);
    },
    [setPaneRef, projectSwipeRef],
  );
  const workspaceHeader = (
    <SidebarWorkspaceHeader
      inset={inset}
      cwd={cwd}
      headerProject={headerProject}
      remoteProject={remoteProject}
      worktreeTabStats={worktreeTabStats}
      onSelectWorkspace={onSelectWorkspace}
      workspaceSwitchPending={workspaceSwitchPending}
      workspaceSwitchError={workspaceSwitchError}
      projectLabel={projectLabel}
      onGoToFile={onGoToFile}
      projectMenu={headerProjectMenu.element}
      setSlideRef={(element) => {
        slideRefs.current[0] = element;
      }}
    />
  );

  // The inset list names its loose sessions like the groups above them, and
  // carries the filter the search row holds elsewhere.
  const sessionsFilterButton = (
    <SessionsHeaderButton
      label={t("shell.filters.filter_sessions")}
      active={filtersActive}
      open={!!filterMenu}
      hasPopup
      onClick={onFilterButtonClick}
    >
      <ListFilter className="size-3" strokeWidth={1.75} />
    </SessionsHeaderButton>
  );
  // Stands in for the date labels when no loose session is listed, so the
  // filter stays reachable.
  const sessionsLabel = inset ? (
    <SidebarSectionLabel label={t("shell.sidebar.sessions")}>
      {sessionsFilterButton}
    </SidebarSectionLabel>
  ) : null;

  const navList = inset ? (
    <SidebarNavList
      search={
        onSearch ? { active: searchActive, onClick: onSearch } : undefined
      }
      items={[
        onOpenInbox && {
          label: t("shell.sidebar.inbox"),
          icon: Inbox,
          active: inboxActive,
          dot: inboxUnseen,
          onClick: onOpenInbox,
          onOpenContextMenu: (x, y) => {
            headerProjectMenu.close();
            insetInboxTrigger.current =
              document.activeElement instanceof HTMLElement
                ? document.activeElement
                : null;
            setInsetInboxMenu({ x, y });
          },
        },
        notesEnabled &&
          onOpenNotes && {
            label: t("shell.sidebar.notes"),
            icon: StickyNote,
            active: notesActive,
            onClick: onOpenNotes,
          },
        onOpenAutomations && {
          label: t("shell.sidebar.automations"),
          icon: Zap,
          active: automationsActive,
          onClick: onOpenAutomations,
        },
      ]}
    />
  ) : null;

  const filesPane = (
    <SidebarFilesPane
      active={paneTab === "files"}
      filesSearchOpen={filesSearchOpen}
      searchFocusToken={searchFocusToken}
      gitRoot={gitRoot}
      cwd={cwd}
      explorer={explorer.current}
      inset={inset}
      remoteProject={remoteProject}
      gitStatuses={gitStatuses}
      onOpenFile={onOpenFile}
      onOpenTerminal={onOpenTerminal}
      onFileMoved={onFileMoved}
      onFileDeleted={onFileDeleted}
      onOpenFilesSearch={onOpenFilesSearch}
      onFilesSearchOpenChange={onFilesSearchOpenChange}
    />
  );
  const changesPane = (
    <SidebarChangesPane
      active={paneTab === "changes"}
      gitRoot={gitRoot}
      panesOpen={panesOpen}
      inset={inset}
      textHarness={textHarness}
      selectedDiffPath={selectedDiffPath}
      selectedDiffKind={selectedDiffKind}
      selectedCommitSha={selectedCommitSha}
      onOpenDiff={onOpenDiff}
      onOpenFile={onOpenFile}
      onOpenAllChanges={onOpenAllChanges}
      onOpenCommit={onOpenCommit}
    />
  );

  const graphPane = paneHost ? (
    <SidebarGraphPane
      active={paneTab === "graph"}
      gitRoot={gitRoot}
      panesOpen={panesOpen}
      selectedCommitSha={selectedCommitSha}
      onOpenCommit={onOpenCommit}
    />
  ) : null;

  const tasksPane = paneHost ? (
    <SidebarTasksPane
      active={paneTab === "tasks"}
      gitRoot={gitRoot}
      activeSessionId={activeSessionId}
      remoteProject={remoteProject}
      tasks={shellTasks.tasks}
      history={sessionShellHistory.history}
      historyLoading={sessionShellHistory.loading}
      historyLoaded={sessionShellHistory.loaded}
      onRefreshHistory={sessionShellHistory.refresh}
      unreachable={shellTasks.unreachable}
      onClearFinished={shellTasks.clearFinished}
      onRemove={shellTasks.removeTask}
    />
  ) : null;

  const sidebarTabs = {
    tabs: visibleTabs,
    activeTab: tab,
    sortable,
    changesLabel,
    hasChangeStats,
    changeAdditions,
    changeDeletions,
    onPick: onTabChange,
  };

  const sidebarContent = (
    <aside
      ref={setSidebarRef}
      // The inset card's own edge separates it from the sidebar.
      className={`relative flex h-full min-h-0 shrink-0 flex-col${
        inset
          ? " inset-sidebar overflow-x-clip"
          : " body-glass border-r border-stroke"
      }`}
    >
      {/* The inset layout keeps the open-rail header either way: its menu
          switches projects. */}
      <SidebarHeader
        railVisible={railVisible}
        inset={inset}
        titleBarAbove={titleBarAbove}
        compactRailVisible={compactRailVisible}
        compactProjectRail={compactProjectRail}
        workspaceHeader={workspaceHeader}
        tabs={sidebarTabs}
        picker={
          onSelectProject
            ? {
                cwd,
                recents,
                busy: projectPathBusy(busyProjectPaths, cwd),
                onSelectProject,
                onOpenProject,
                onRemoveProject,
                onNew,
                onSearch,
                onOpenInbox,
                onOpenNotificationSettings,
                onOpenNotes: notesEnabled ? onOpenNotes : undefined,
                onOpenAutomations,
                searchActive,
                inboxActive,
                notesActive,
                automationsActive,
                inboxUnseen,
              }
            : null
        }
        canGoBack={canGoBack}
        canGoForward={canGoForward}
        onGoBack={onGoBack}
        onGoForward={onGoForward}
        onToggleProjectRail={onToggleProjectRail}
      />
      <>
        {paneHost ? null : filesPane}
        {tab === "sessions" && cwd && cwd !== "~" && !inset ? (
          <div className="flex h-9 shrink-0 items-center gap-1 border-b border-stroke px-2 transition-colors focus-within:border-accent/60">
            <div className="relative flex h-[30px] min-w-0 flex-1 items-center">
              <Search className="pointer-events-none absolute left-2 size-3 shrink-0 opacity-50" />
              {sessionSearchInput}
            </div>
            {sessionsFilterButton}
          </div>
        ) : null}
        <div
          ref={(el) => {
            sessionsLock(el);
            sessionsScrollRef.current = el;
            slideRefs.current[1] = el;
          }}
          className={`sidebar-session-scroll flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-none ${
            tab === "sessions" ? "" : "hidden"
          }`}
          // Marks a scrolled list straight on the element, so the header's
          // fade comes and goes without re-rendering the rows.
          onScroll={
            inset
              ? (event) =>
                  event.currentTarget.toggleAttribute(
                    "data-scrolled",
                    event.currentTarget.scrollTop > 0,
                  )
              : undefined
          }
        >
          {navList}
          {/* The project's Monos, above its folders. */}
          {inset && railMonos && inProject ? (
            <MonoRailSection {...railMonos} project={cwd} />
          ) : null}
          {!cwd || cwd === "~" ? (
            <SidebarNoProject inset={inset} onOpenProject={onOpenProject} />
          ) : (
            <div className="flex min-h-0 flex-1 flex-col">
              <SidebarSessionsPlaceholder
                pendingFirstLoad={pendingFirstLoad}
                failed={status === "error" && projectSessions.length === 0}
                empty={visibleSessions.length === 0}
                inset={inset}
                sessionsLabel={sessionsLabel}
                narrowedByUser={narrowedByUser}
                searchNarrowed={searchNarrowed}
                remoteProject={remoteProject}
                machineConnected={!!remote.machine}
              />
              {visibleSessions.length === 0 ? null : (
                <SidebarSessionList
                  entries={sessionListEntries}
                  inset={inset}
                  searchNarrowed={searchNarrowed}
                  firstGroupIndex={firstGroupIndex}
                  firstLooseSessionIndex={firstLooseSessionIndex}
                  groupFollows={groupFollows}
                  looseSessionLabels={looseSessionLabels}
                  busySessionIds={listedBusySessionIds}
                  unseenFinishedIds={unseenFinishedIds}
                  approvalSessionIds={listedApprovalSessionIds}
                  cwd={cwd}
                  sessionMotion={sessionInsertMotion}
                  sessionTreeProps={sessionTreeProps}
                  sessionsLabel={sessionsLabel}
                  sessionsFilterButton={sessionsFilterButton}
                  hasMoreSessions={hasMoreSessions}
                  loadMoreRef={loadMoreRef}
                  visibleFolderIds={visibleFolderIds}
                  sortable={folderSortable}
                  renamingFolderId={renamingFolderId}
                  setRenamingFolderId={setRenamingFolderId}
                  sessionFolders={sessionFolders}
                  commitSessionFolders={commitSessionFolders}
                  isSessionDrop={isSessionDrop}
                  onFolderContextMenu={onFolderContextMenu}
                  onNew={onNew}
                  onNewInFolder={onNewInFolder}
                  onToggleCollapsed={(reminders, collapsed) => {
                    if (reminders) {
                      setReminderSessionsCollapsed(collapsed);
                      saveReminderSessionsCollapsed(cwd, collapsed);
                      return;
                    }
                    setPinnedSessionsCollapsed(collapsed);
                    savePinnedSessionsCollapsed(cwd, collapsed);
                  }}
                />
              )}
            </div>
          )}
        </div>
        {paneHost ? null : changesPane}
        <SidebarFooter
          show={showSidebarFooter}
          liveAgents={liveAgents}
          activeSessionId={activeSessionId}
          onSelectAgent={onSelectAgent}
          compactRailVisible={compactRailVisible}
          updateNotice={updateNotice}
          onOpenWhatsNew={onOpenWhatsNew}
          onDismissUpdate={onDismissUpdate}
          inset={inset}
          inProject={inProject}
          compactProjectRail={compactProjectRail}
          onOpenSettings={onOpenSettings}
          spaces={
            inset && onSelectProject
              ? {
                  projects: spaceProjects,
                  cwd,
                  busyProjectPaths,
                  onSelectProject,
                  onProjectContextMenu: headerProjectMenu.open,
                }
              : null
          }
        />
      </>
      <SidebarOverlays
        insetInboxMenu={insetInboxMenu}
        inboxProjectPaths={[...collectRailProjects(recents, cwd).keys()]}
        onOpenNotificationSettings={onOpenNotificationSettings}
        onCloseInboxMenu={() => {
          setInsetInboxMenu(null);
          insetInboxTrigger.current?.focus();
        }}
        sessionMenu={sessionMenu}
        sessionMenuItems={sessionMenuItems}
        sessionMenuLabel={
          multipleMenuSessions
            ? t("shell.sidebar.selected_session_actions", {
                count: menuSessionIds.length,
              })
            : t("shell.sidebar.session_actions")
        }
        onSessionMenuPick={onSessionMenuPick}
        onCloseSessionMenu={closeSessionMenu}
        folderMenu={folderMenu}
        folderMenuItems={folderMenuItems}
        folderMenuLabel={t("shell.sidebar.folder_actions")}
        folder={menuFolder}
        onFolderColorChange={onFolderColorChange}
        onFolderCustomColorChange={onFolderCustomColorChange}
        onFolderMenuPick={onFolderMenuPick}
        onCloseFolderMenu={() => setFolderMenu(null)}
        filterMenu={filterMenu}
        sessionHarnesses={sessionHarnesses}
        sessionFilters={sessionFilters}
        onSessionFiltersChange={onSessionFiltersChange}
        onCloseFilterMenu={() => setFilterMenu(null)}
        linkingSession={linkingSession}
        linkingSessionTitle={
          linkingSession
            ? sessionDisplayTitle(
                linkingSession.title,
                linkingSession.harness,
                t,
              )
            : ""
        }
        onSaveLinkedWorkItem={(item) => {
          if (!linkingSession) return;
          onSetSessionLinkedWorkItem?.(linkingSession.id, item);
          setLinkingSession(null);
        }}
        onCloseLinkDialog={() => setLinkingSession(null)}
      />
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={t("shell.sidebar.resize")}
        aria-valuenow={resize.width}
        aria-valuemin={minWidth}
        aria-valuemax={MAX_WIDTH}
        tabIndex={0}
        onKeyDown={(event) => {
          if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
          event.preventDefault();
          const step = event.shiftKey ? 64 : 16;
          resize.setPaneWidth(
            resize.width + (event.key === "ArrowRight" ? step : -step),
          );
        }}
        className={`absolute inset-y-0 -right-px z-10 w-1.5 cursor-col-resize touch-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent${
          inset
            ? ""
            : resize.dragging
              ? " bg-content/15"
              : " hover:bg-content/10"
        }`}
        onPointerDown={resize.onPointerDown}
        onDoubleClick={resize.onDoubleClick}
      />
    </aside>
  );

  const rails = (
    <SidebarRails
      compactVisible={compactRailVisible}
      projectMounted={railMounted.current && !!onSelectProject && !!onOpenProject}
      projectVisible={railVisible}
      inset={inset}
      sharedWidth={railSharedWidth}
      cwd={cwd}
      recents={recents}
      busyProjectPaths={busyProjectPaths}
      visibleTabs={visibleTabs}
      tab={tab}
      panelOpen={panelOpen}
      changesLabel={changesLabel}
      changeAdditions={changeAdditions}
      changeDeletions={changeDeletions}
      hasChanges={hasChanges}
      hasUnseenFinished={hasUnseenFinished}
      inboxUnseen={inboxUnseen}
      onSelectProject={onSelectProject}
      onOpenProject={onOpenProject}
      onRemoveProject={onRemoveProject}
      onCompactTabPick={onCompactTabPick}
      onSearch={onSearch}
      searchActive={searchActive}
      onOpenInbox={onOpenInbox}
      inboxActive={inboxActive}
      onOpenNotificationSettings={onOpenNotificationSettings}
      notesEnabled={notesEnabled}
      onOpenNotes={onOpenNotes}
      notesActive={notesActive}
      onOpenAutomations={onOpenAutomations}
      automationsActive={automationsActive}
      onOpenSettings={onOpenSettings}
      onToggleProjectRail={onToggleProjectRail}
      onGoBack={onGoBack}
      onGoForward={onGoForward}
      canGoBack={canGoBack}
      canGoForward={canGoForward}
      titleBarAbove={titleBarAbove}
      railMonos={railMonos}
      monoViewActive={monoViewActive}
      liveAgents={liveAgents}
      activeSessionId={activeSessionId}
      onSelectAgent={onSelectAgent}
      settingsOpen={settingsOpen}
      settingsSection={settingsSection}
      onSelectSettingsSection={onSelectSettingsSection}
      onCloseSettings={onCloseSettings}
      updateNotice={updateNotice}
      onOpenWhatsNew={onOpenWhatsNew}
      onDismissUpdate={onDismissUpdate}
    />
  );

  return (
    <div
      className={`flex h-full shrink-0 ${
        railVisible || compactRailVisible || sidebarVisible || drawerRendered
          ? ""
          : "hidden"
      }`}
    >
      {rails}
      {sidebarVisible ? sidebarContent : null}
      {paneHost?.host && paneTab
        ? createPortal(
            <RightPanel
              tab={paneHost.tab}
              tabs={rightTabOrder}
              onReorder={onReorderRightTabs}
              changesLabel={changesLabel}
              hasChangeStats={hasChangeStats}
              changeAdditions={changeAdditions}
              changeDeletions={changeDeletions}
              tasksRunning={shellTasks.tasks.filter(isShellRunning).length}
              tasksUnseen={unseenFinishedTasks}
              onTabChange={paneHost.onTabChange}
            >
              {filesPane}
              {changesPane}
              {graphPane}
              {tasksPane}
            </RightPanel>,
            paneHost.host,
          )
        : null}
      {drawerRendered ? (
        // Pinned to the right edge, so the sidebar slides in as the width grows.
        <div
          ref={drawerRef}
          data-sidebar-drawer={drawerClosing ? "closing" : "open"}
          inert={drawerClosing || undefined}
          className={`flex shrink-0 justify-end overflow-hidden ${
            drawerClosing ? "pointer-events-none" : ""
          }`}
        >
          {sidebarContent}
        </div>
      ) : null}
      {peekRendered
        ? createPortal(
            <>
              <div
                ref={peekBackdropRef}
                aria-hidden
                className="sidebar-peek-backdrop pointer-events-none fixed inset-0"
                style={{ zIndex: LAYER.peek }}
              />
              <div
                ref={peekRef}
                data-sidebar-peek={peekClosing ? "closing" : "open"}
                inert={peekClosing || undefined}
                className={`sidebar-peek fixed bottom-1.5 left-1.5 top-10 flex overflow-hidden rounded-[10px] border text-content ${
                  peekClosing ? "pointer-events-none" : ""
                }`}
                style={{ zIndex: LAYER.peek }}
              >
                {sidebarContent}
              </div>
            </>,
            document.body,
          )
        : null}
    </div>
  );
}

export const Sidebar = memo(SidebarComponent);
