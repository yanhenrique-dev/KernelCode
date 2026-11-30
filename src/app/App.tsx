import { useSessionOpenActions } from "./hooks/useSessionOpenActions";
import { isBlankSession } from "../features/projects/model/projectReturn";
import { useSessionFocusActions } from "./hooks/useSessionFocusActions";
import { useInboxComposerStart } from "./hooks/useInboxComposerStart";
import { useDiffOpenHandlers } from "./hooks/useDiffOpenHandlers";
import { useProjectTerminalDockAnimation } from "./hooks/useProjectTerminalDockAnimation";
import { useInboxAskSession } from "./hooks/useInboxAskSession";
import { useApprovalHandlers } from "./hooks/useApprovalHandlers";
import { useStopTurn } from "./hooks/useStopTurn";
import { useHarnessEvents } from "./hooks/useHarnessEvents";
import { useSessionAutosave } from "./hooks/useSessionAutosave";
import {
  enqueueMonoSessionCompletion,
  MonoSessionCompletionBatches,
} from "../features/monos/model/monoSessionCompletion";
import { useLocale } from "../shared/lib/locale";
import { trNow } from "./model/localeNow";

import { useAppViewNavigation } from "./hooks/useAppViewNavigation";
import {
  useDisplayedTabClose,
  type DisplayedTabNavigation,
} from "./hooks/useDisplayedTabClose";
import { useDisplayedTabOrder } from "./hooks/useDisplayedTabOrder";
import { useTabsClose } from "./hooks/useTabsClose";
import { useWorkspaceTabLifecycle } from "./hooks/useWorkspaceTabLifecycle";
import { useWorkspacePaneMutations } from "./hooks/useWorkspacePaneMutations";
import { useWorkspacePanePlacement } from "./hooks/useWorkspacePanePlacement";
import { useTitleTabs } from "./hooks/useTitleTabs";
import {
  WorkspaceTabStack,
  type WorkspacePaneProps,
  type WorkspaceSessionPaneProps,
} from "./ui/WorkspaceTabStack";
import {
  AutomationsView,
  InboxView,
  NotesView,
  WorkspaceAppViews,
} from "./ui/WorkspaceAppViews";
import { WorkspaceDock } from "./ui/WorkspaceDock";
import { WorkspaceRightPanel } from "./ui/WorkspaceRightPanel";
import { WorkspaceOverlays } from "./ui/WorkspaceOverlays";
import { GlobalOverlays } from "./overlays/GlobalOverlays";
import {
  LinkedWorkItemPanel,
  LinkedWorkItemPanels,
  useLinkedWorkItemPanels,
  useLinkedWorkItemOpen,
  useLinkedWorkItemUpdateNotice,
} from "./overlays/LinkedWorkItemPanels";
import { MonoSettingsOverlay } from "./overlays/MonoSettingsOverlay";
import { useMonoOverlayActions } from "./overlays/useMonoOverlayActions";
import { useMonoLaunchedActions } from "./overlays/useMonoLaunchedActions";
import { useNavigationMenuActions } from "./overlays/useNavigationMenuActions";
import {
  useFilePickerActions,
  useFileOpenAction,
} from "./overlays/useFilePickerActions";
import {
  useOverlayNotices,
  useLiveAgentSelection,
} from "./overlays/useOverlayNotices";
import { useProjectOpenActions } from "./overlays/useProjectOpenActions";
import { useProjectRemoval } from "./overlays/useProjectRemoval";
import { useReminderNotices } from "./overlays/useReminderNotices";
import {
  useRemoteDialogActions,
  useRemoteSnapshot,
} from "./overlays/useRemoteDialogActions";
import { useSessionDeleteActions } from "./overlays/useSessionDeleteActions";
import { useSessionDeleteDialogState } from "./overlays/useSessionDeleteDialogState";
import { useSessionMenuActions } from "./overlays/useSessionMenuActions";
import { useSessionRemovalTransaction } from "./overlays/useSessionRemovalTransaction";
import { useTerminalOverlayActions } from "./overlays/useTerminalOverlayActions";
import {
  useWindowCloseGuard,
  isPrimaryWindow,
  confirmDiscardUnsaved,
} from "./overlays/useWindowCloseGuard";
import { useWorktreeRemoval } from "./overlays/useWorktreeRemoval";
import { useWorktreeSwitch } from "./overlays/useWorktreeSwitch";
import { WorkspaceFrame } from "./ui/WorkspaceFrame";
import { useFilePaneClose } from "./hooks/useFilePaneClose";
import { useDisplayedTabShortcuts } from "./hooks/useDisplayedTabShortcuts";
import { useRightPanelState } from "./hooks/useRightPanelState";
import { useProjectTerminalDock } from "./hooks/useProjectTerminalDock";
import { useDockTerminalShortcuts } from "./hooks/useDockTerminalShortcuts";
import { useSessionChoiceHandlers } from "./hooks/useSessionChoiceHandlers";
import { useSessionWorkspaceChanges } from "./hooks/useSessionWorkspaceChanges";
import { useProjectFileHandlers } from "./hooks/useProjectFileHandlers";
import { useBtwThreadControls } from "./hooks/useBtwThreadControls";
import { useBtwThreadCore } from "./hooks/useBtwThreadCore";
import { useWorkspaceShortcuts } from "./hooks/useWorkspaceShortcuts";
import { useWorkspaceTerminalOpen } from "./hooks/useWorkspaceTerminalOpen";
import { useWorkspaceNavigation } from "./hooks/useWorkspaceNavigation";
import { useIdleSessionDetach } from "./hooks/useIdleSessionDetach";
import { useProviderSessionSync } from "./hooks/useProviderSessionSync";
import { useHistorySessionMutations } from "./hooks/useHistorySessionMutations";
import { useSessionLaunch } from "./hooks/useSessionLaunch";
import { useCliLaunch } from "./hooks/useCliLaunch";
import { useSessionSubmit } from "./hooks/useSessionSubmission";
import { useSessionQueue } from "./hooks/useSessionQueue";
import { useUsageLimitRecovery } from "./hooks/useUsageLimitRecovery";
import { useMonoWorkspaceView } from "./hooks/useMonoWorkspaceView";
import { useTabNavigation } from "./hooks/useTabNavigation";
import { useEditorNavigation } from "./hooks/useEditorNavigation";
import { useFilePicker } from "./hooks/useFilePicker";
import { useFileEditorStatus } from "./hooks/useFileEditorStatus";
import { useAppNotices } from "./hooks/useAppNotices";
import { useSidebarRailState } from "./hooks/useSidebarRailState";
import { useFilesSearchState } from "./hooks/useFilesSearchState";
import { beginTabSwitch, commitTabSwitch } from "./model/navigationPerformance";
import {
  SessionStateContext,
  useWorkspaceSessionState,
} from "../features/sessions/model/sessionStateStore";
import { submitWithSettlement } from "./model/managedSubmission";
import { type SubmissionAcceptance } from "./model/submissionAcceptance";
import type { Submit } from "./model/submission";
import { ciRepairSessions } from "../features/inbox/model/ciRepairSessions";
import { rebaseCiRepairs } from "../features/inbox/model/ciRepairTracking";
import { invokeCommand } from "../platform/tauri/commands";
import { invoke } from "../platform/tauri/invoke";
import {
  orchestrationCheckoutCwd,
  orchestrationProjectCwd,
  orchestrator,
  workspaceIdentity,
} from "../features/orchestration/model/orchestration";
import {
  modelsFor,
  subscribePickerVisibility,
} from "../features/sessions/model/models";
import {
  isHarnessAvailable,
  subscribeHarnessAvailability,
} from "../integrations/harness/core/availability";
import { subscribeProjectProviders } from "../features/sessions/model/projectProviders";
import {
  validateOrchestrationSettings,
  withOrchestrationProposal,
  type OrchestrationProposal,
} from "../features/orchestration/model/orchestrationPlan";
import {
  attachOrchestrationWorkers,
  consolidateOrchestrationTabs,
  prepareOrchestrationWorkerDetails,
} from "../features/orchestration/model/orchestrationWorkspace";
import {
  OrchestrationActions,
  OrchestrationWorkers,
  type OrchestrationWorkerDetail,
} from "../features/orchestration/ui/OrchestrationActions";
import { flushSync } from "react-dom";
import { listen } from "../platform/tauri/events";
import { getCurrentWindow } from "../platform/tauri/window";
import {
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useStableValue } from "../shared/hooks/useStableValue";
import { beginLayoutTransition } from "../shared/lib/layoutTransition";
import { setsEqual } from "../shared/lib/sets";
import { slideChatWidths, type ChatSlide } from "../shared/lib/chatSlide";
import { SYSTEM_RESUMED_EVENT } from "../shared/lib/systemEvents";
import { setTopChromeInset } from "../shared/lib/topChromeInset";
import { Sidebar } from "./shell/Sidebar";
import { TitleBar } from "./shell/TitleBar";
import {
  appViewTabId,
  monoTabId,
  reconcileTitleTabOrder,
  type AppView,
} from "../features/workspace/model/appViewTabs";
import { WindowControls } from "../platform/tauri/WindowControls";
import { MonoOverview } from "../features/monos/ui/MonoOverview";
import { MonoActivityView } from "../features/monos/ui/MonoActivityView";
import {
  launchedSessionState,
  monoSpawnedSessions,
  type LaunchedSessionState,
  type LaunchedSessionView,
} from "../features/monos/model/monoSpawnedSessions";
import { resolveMonoActivity } from "../features/monos/model/monoActivity";
import { MenuBar } from "./shell/MenuBar";
import {
  type WorktreeFocus,
  useWorktreeFocus,
} from "../features/source-control/model/worktreeFocus";
import { useProjectDiffStats } from "../features/source-control/hooks/useProjectDiffStats";
import {
  createOrchestrationWorktree,
  detachSessionWorktree,
  createWorktree,
  listWorktrees,
  orchestrationWorktreeBranchName,
  removeOrchestrationBranch,
  removeOrchestrationWorktree,
} from "./overlays/worktreeModel";
import { UsageFooter } from "../features/sessions/ui/UsageFooter";
import { useProjectBranches } from "../features/source-control/hooks/useProjectBranches";
import { useInboxActivity } from "../features/inbox/hooks/useInboxUnseen";
import {
  applyInsetLayout,
  INSET_LAYOUT_DEFAULT,
  loadInsetLayout,
  loadProjectRailOpen,
  loadSessionSidebarOpen,
  subscribeInsetLayout,
  saveProjectRailOpen,
  saveSessionSidebarOpen,
  type SidebarTabId,
} from "../features/settings/model/appearance";
import {
  loadProjectSidebarTab,
  saveProjectSidebarTab,
} from "../features/settings/model/projectSidebarTab";
import { useFullscreen } from "../platform/tauri/useFullscreen";
import {
  applyUiScale,
  loadUiScale,
  saveUiScale,
  UI_SCALE_DEFAULT,
  zoomInUiScale,
  zoomOutUiScale,
} from "../features/settings/model/uiScale";
import { useDiscordPresence } from "./hooks/useDiscordPresence";
import { useSleepInhibitor } from "./hooks/useSleepInhibitor";
import { prefetchProjectFiles } from "../features/files/model/fileIndex";
import {
  findSurfacePane,
  focusedFileTab,
  isolateTerminalPanes,
  isFilesystemTab,
  leafIds,
  newPlanTab,
  newTab,
  newAgentTab,
  openEditorTab,
  pinEditorFile,
  splitPane,
  surfacePanes,
  updateTerminalTab,
  withSurfacePanes,
  type WorkspaceTab,
} from "../features/workspace/model/layout";
import {
  lastUserBlockId,
  selectedChangeKind,
  selectedChangePath,
  selectedCommitSha,
} from "./model/titleTabFacts";
import {
  collectWorktreeTabStats,
  selectDeckProjectTabs,
} from "./model/deckTabs";
import {
  collectRunningTerminals,
  isRunningTerminalOpen,
} from "./model/runningTerminals";
import { sameSettings } from "../shared/lib/settings";
import { nudgeOpenEditors, trackSessionEdits } from "./data/fsNudges";
import {
  findProjectTerminal,
  patchProjectTerminals,
  type DockSide,
  type ProjectTerminalDock as ProjectTerminal,
} from "../features/projects/model/projectTerminal";
import { insertTabBesideActive } from "../features/workspace/model/tabGroups";
import { type WindowTransferPayload } from "./model/windowTransfer";
import {
  newTerminalCwd,
  type TerminalMetaPatch,
} from "../features/terminal/model/terminalTab";
import {
  applyHarnessEvent,
  appendSteerUser,
  bindHarnessSession,
  cancelHarnessTurn,
  canCompactHarnessContext,
  canSteerHarness,
  compactHarnessContext,
  runHarnessCommand,
  discardHarnessSession,
  forgetHarnessSession,
  resumeOpenCodeStreams,
  isLiveHarness,
  latestTurnNeedsHarnessLogin,
  probeHarnessAvailability,
  readOpenCodeSessionContext,
  refreshHarnessCatalogs,
  registerBuiltinHarnesses,
  respondHarnessApproval,
  respondHarnessQuestion,
  steerHarnessTurn,
  startHarnessBridge,
  stopHarnessSession,
  stopHarnessTextPrompts,
  pickTextHarness,
} from "../integrations/harness";
import {
  buildDeterministicHandoff,
  buildHandoffComposerCard,
  HANDOFF_TITLE,
  sessionChildHarnesses,
  sessionThroughTurn,
} from "../features/sessions/model/handoff";
import {
  btwTurnHarness,
  supportsBtwHarness,
} from "../features/sessions/model/btw";

import { sessionEditPaths } from "../features/sessions/model/checkpointEdits";
import { useSessionChangeTotals } from "../features/sessions/ui/SessionReview";
import { createEditedResendCoordinator } from "../features/sessions/model/editLastTurn";
import {
  finishSessionTurn,
  applySessionCheckpoint,
  forgetSessionCheckpoint,
  flushSessionCheckpoint,
  notifyReviewChanged,
  sessionCheckpointCleanupSafe,
} from "../features/sessions/model/checkpoint";
import { notifyDirsChanged } from "../features/files/model/fileTree";
import { nudgeWorkspace } from "./data/fsNudges";
import {
  mergeModelSettings,
  nativeModelId,
  preferredModelSettings,
  resolveModel,
  saveLastModelSettings,
} from "../features/sessions/model/models";

import {
  latestPlanBlockId,
  PLAN_ADJUST_EVENT,
  planTitle,
} from "../features/sessions/model/plan";
import {
  TASK_CONTINUE_EVENT,
  TASK_DISMISS_EVENT,
} from "../features/sessions/model/taskList";
import { pathKey, projectName } from "../shared/lib/paths";
import { rebaseProjectData } from "../features/projects/model/projectData";
import {
  rememberProjectLocation,
  synchronizeProjectLocation,
} from "../features/projects/data/projectLocation";
import {
  lastProjectPath,
  loadRecents,
  isLocalProject,
  isRemoteProjectPath,
  looksLikeProject,
  normalizeProjectPath,
  rememberProject,
  replaceProjectPath,
  sameProjectPath,
} from "../features/projects/model/recents";
import {
  filterTabsForProject,
  workspaceTabCwd,
  workspaceTabWorktree,
  focusedWorkspaceTabCwd,
} from "../features/workspace/model/workspaceTabGroups";
import { applyAddToChatRequest } from "../features/sessions/model/addChatToWorkspace";
import { newWorkspaceSession } from "./model/newWorkspaceSession";
import {
  ADD_TO_CHAT_EVENT,
  type AddToChatRequest,
} from "../features/sessions/model/quoteDraft";
import {
  HARNESSES,
  HARNESS_LABEL,
  HARNESS_TITLE,
  canReplaceSessionTitle,
  formatSessionTitle,
  sessionNeedsInput,
  newDefaultSession,
  newSession,
  repairBlankSessionProvider,
  removeSessionDraft,
  sessionDisplayTitle,
  sessionDraftBlock,
  sessionWorkCwd,
  titleFromPrompt,
  type Attachment,
  type Block,
  type BtwThread,
  type LinkedWorkItem,
  type ModelTarget,
  type PlanBuildTarget,
  type QueuedMessage,
  type Session,
} from "../features/sessions/model/session";

import type { GoalAction } from "../features/sessions/model/goalCommand";
import {
  discardDraftSessionRecord,
  getSession,
  readSession,
  listLinkedSessions,
  deleteSession,
  listSessionsByProject,
  persistFingerprint,
  rebaseProjectSessions,
  replaceInFlightSessions,
  saveWorkspaceSnapshot,
  shouldPersistSession,
  upsertSession,
  flushSessionWrites,
  type SessionSummary,
} from "../features/sessions/data/sessionStore";
import {
  TranscriptPool,
  TranscriptPoolOutlet,
} from "../features/sessions/ui/TranscriptPool";
import { liveAgentsFromSessions } from "../features/sessions/model/liveAgents";
import { useUnseenFinishedSessions } from "../features/sessions/hooks/useUnseenFinishedSessions";
import { useUnseenReplyCounts } from "../features/sessions/hooks/useUnseenReplyCounts";
import {
  loadNotificationsEnabled,
  announceSessionFinished,
  probeNotificationPermission,
  setWindowFocused,
} from "../features/notifications/data/notifications";
import { useInputNotifications } from "../features/notifications/hooks/useInputNotifications";
import {
  canTabVisitBack,
  canTabVisitForward,
  emptyTabVisitHistory,
  pruneTabVisitHistory,
  recordTabVisit,
  type TabVisitHistory,
} from "../features/workspace/model/tabVisitHistory";
import { operatorEnabledInThread } from "../features/sessions/model/operatorCommand";
import {
  findMono,
  isMonoSession,
  listMonos,
  loadOpenMono,
  monoForSession,
  monoLook,
  monosSnapshot,
  monoState,
  rebaseMonoProjects,
  saveOpenMono,
  subscribeMonos,
  type MonoState,
} from "../features/monos/model/mono";
import { useMonoHabits } from "./hooks/useMonoHabits";
import {
  dropRelays,
  isHabitRun,
  relayApproval,
} from "../features/monos/model/monoHabits";
import { detachMonoTabs } from "../features/monos/model/monoWorkspace";
import { warmNativeSkills } from "../features/skills/model/skills";
import { nativeSkillContextForSession } from "../features/sessions/model/sessionSkills";
import {
  loadSessionFolders,
  placeSessionInFolder,
  saveSessionFolders,
} from "../features/sessions/model/sessionFolders";
import { loadNotes } from "../features/notes";
import {
  artifactCards,
  removeArtifactCard,
  ARTIFACT_DELETED_EVENT,
} from "../features/artifacts/data/artifacts";
import {
  claimDueAutomations,
  listAutomations,
  recoverAutomationRuns,
  updateAutomationRun,
} from "../features/automations/data/automations";
import type {
  Automation,
  AutomationRun,
} from "../features/automations/model/automations";
import {
  MARK_DELIVERABLE_EVENT,
  REMOVE_DELIVERABLE_EVENT,
  addDeliverable,
  removeDeliverable,
} from "../features/sessions/model/deliverables";
import { claimInboxAutomationRuns } from "../features/automations/data/automationEvents";
import {
  SECOND_OPINION_TITLE,
  buildSecondOpinionRequest,
  harnessForTurn,
  turnEditedFiles,
  turnUserRequest,
} from "../features/sessions/model/secondOpinion";

import { SessionPane } from "../features/sessions/ui/SessionPane";
import { preloadNavigationWhenIdle } from "./model/preloadNavigation";
import { requestTranscriptJump } from "../features/sessions/model/transcriptJump";
import type { SettingsAnchor } from "../features/settings/ui/SettingsView";
import {
  REMOTE_HISTORY_UPDATED,
  rememberRemotePendingWorktree,
  rememberRemoteSession,
  remoteTabCwd,
} from "../features/connections/model/connections";
import {
  buildRemotePlan,
  remoteSessionActions,
} from "../features/connections/model/remoteSessionActions";
import {
  remotePath,
  remoteProjectFor,
  remoteSessionGitCwd,
} from "../features/connections/model/remoteProjects";
import type { InboxSessionPortal } from "../features/inbox/ui/InboxDiscussionPanel";
import { linkedWorkItemFromAutomationEvent } from "../features/sessions/data/sessionWorkItem";
import type { LinkedSessionUpdate } from "../features/inbox/model/linkedSessionUpdates";
import {
  loadCollapsedProjectRailMode,
  loadLiveAgentsEnabled,
  loadNotesEnabled,
  loadMonosEnabled,
  subscribeMonosEnabled,
  loadSettingsSection,
  subscribeLiveAgentsEnabled,
  subscribeNotesEnabled,
  type SettingsSectionId,
} from "../features/settings/model/settings";

import {
  replaceProjectHistory,
  historyWithLiveSessions,
  sameSessionSummaries,
  summaryFromSession,
} from "../features/sessions/data/sessionHistory";
import {
  continuePrompt,
  canAutoContinue,
  inFlightRefs,
  inFlightSnapshotKey,
  shouldWriteInFlightSnapshot,
} from "../features/sessions/model/inFlight";
import {
  reconcileProjectReturn,
  type ProjectReturnMemory,
} from "../features/projects/model/projectReturn";
import {
  collectWorkspaceSnapshot,
  workspaceSnapshotKey,
} from "../features/workspace/model/workspaceSnapshot";
import type { InstalledUpdate } from "../shared/lib/updateNotice";
import {
  bindResumedSessions,
  isAppQuitting,
  persistQuitState,
  reapWindowRuntime,
  type ResumedWorkspace,
} from "./data/appLifecycle";

import { logError } from "../shared/lib/log";

/** Stable empty tab list for the title bar while a Mono is in full view. */
const NO_TITLE_TABS: [] = [];

// Register capabilities before composer hooks choose their discovery strategy.
registerBuiltinHarnesses();

type AppProps = {
  windowTransfer?: WindowTransferPayload | null;
  resumed?: ResumedWorkspace | null;
  installedUpdate?: InstalledUpdate | null;
  history?: SessionSummary[];
  historyCwd?: string | null;
};

export default function App(props: AppProps) {
  return (
    <Suspense fallback={null}>
      <Workspace {...props} />
    </Suspense>
  );
}

function Workspace({
  windowTransfer = null,
  resumed = null,
  installedUpdate = null,
  history: bootHistory = [],
  historyCwd: bootHistoryCwd = null,
}: AppProps) {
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
  const openingInboxSessions = useRef(new Map<string, Promise<string>>());
  const [notesViewOpen, setNotesViewOpen] = useState(false);
  const [automationsViewOpen, setAutomationsViewOpen] = useState(false);
  const [openAppViews, setOpenAppViews] = useState<AppView[]>([]);
  // Monos open as title tabs in the inset layout, by Mono id.
  const [openMonoTabs, setOpenMonoTabs] = useState<string[]>([]);
  const [titleTabOrder, setTitleTabOrder] = useState(() =>
    tabs.map((tab) => tab.id),
  );
  const activeAppView: AppView | undefined = searchViewOpen
    ? "search"
    : inboxViewOpen
      ? "inbox"
      : notesViewOpen
        ? "notes"
        : automationsViewOpen
          ? "automations"
          : undefined;
  const [inspectedWorkerId, setInspectedWorkerId] = useState<string | null>(
    null,
  );
  // Set while the lead's tab is still opening; the agent tab lands on the
  // commit that brings it in.
  const [workerDetailRequest, setWorkerDetailRequest] = useState<{
    leadId: string;
    workers: OrchestrationWorkerDetail[];
  } | null>(null);
  const orchestrationRuns = useSyncExternalStore(
    orchestrator.subscribe,
    orchestrator.snapshot,
    orchestrator.snapshot,
  );
  const notesEnabled = useSyncExternalStore(
    subscribeNotesEnabled,
    loadNotesEnabled,
    () => true,
  );
  const liveAgentsEnabled = useSyncExternalStore(
    subscribeLiveAgentsEnabled,
    loadLiveAgentsEnabled,
    () => true,
  );

  const insetLayout = useSyncExternalStore(
    subscribeInsetLayout,
    loadInsetLayout,
    () => INSET_LAYOUT_DEFAULT,
  );
  const [insetRailHost, setInsetRailHost] = useState<HTMLDivElement | null>(
    null,
  );
  const {
    updateNotice,
    setUpdateNotice,
    whatsNewVersion,
    setWhatsNewVersion,
    whatsNewVersionRef,
    failedProjectRemoval,
    setFailedProjectRemoval,
  } = useAppNotices(installedUpdate);
  // Where Settings puts its breadcrumb and actions in the inset title bar.
  const [settingsHeaderHost, setSettingsHeaderHost] =
    useState<HTMLDivElement | null>(null);
  const insetLayoutRef = useRef(insetLayout);
  insetLayoutRef.current = insetLayout;
  // Fullscreen drops the menu bar but keeps the title bar in the body, so
  // floating viewport overlays need the remaining chrome height. The store is
  // shared by the toast stack and the usage popover; outside fullscreen it
  // stays zero so the windowed layering is unchanged.
  useLayoutEffect(() => {
    const measure = () => {
      if (!fullscreen) {
        setTopChromeInset(0);
        return;
      }
      const bars = [
        ...document.querySelectorAll<HTMLElement>("[data-top-chrome]"),
      ];
      const bottom = bars.reduce(
        (max, bar) => Math.max(max, bar.getBoundingClientRect().bottom),
        0,
      );
      setTopChromeInset(bottom);
    };
    measure();
    const bars = [
      ...document.querySelectorAll<HTMLElement>("[data-top-chrome]"),
    ];
    const observer =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(measure);
    for (const bar of bars) observer?.observe(bar);
    window.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [fullscreen]);
  // The inset layout's project tools beside the card.
  const {
    host: rightPanelHost,
    setHost: setRightPanelHost,
    open: rightPanelOpen,
    tab: rightPanelTab,
    closing: rightPanelClosing,
    setClosing: setRightPanelClosing,
    show: showRightPanel,
    toggle: onToggleRightPanel,
    resize: rightPanelResize,
    panelRef: rightPanelRef,
    setRef: setRightPanelRef,
  } = useRightPanelState();
  const rightPanelAnimation = useRef<Animation | null>(null);
  const endRightPanelTransition = useRef<(() => void) | null>(null);
  const rightPanelWasOpen = useRef(rightPanelOpen);
  // The chat columns walked across the pane for the length of the slide.
  const rightPanelChatSlide = useRef<ChatSlide | null>(null);
  const releaseRightPanelChat = useCallback(() => {
    rightPanelChatSlide.current?.release();
    rightPanelChatSlide.current = null;
  }, []);
  useLayoutEffect(() => {
    applyInsetLayout(insetLayout);
  }, [insetLayout]);
  // The title bar's navigation spans the open rail, so its tabs line up with
  // the card. Written straight to the shell to follow a rail drag per frame.
  useLayoutEffect(() => {
    const host = insetRailHost;
    const shell = host?.closest<HTMLElement>(".inset-shell");
    if (!host || !shell) return;
    const sync = () =>
      shell.style.setProperty("--inset-rail-width", `${host.offsetWidth}px`);
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(host);
    return () => {
      observer.disconnect();
      shell.style.removeProperty("--inset-rail-width");
    };
  }, [insetRailHost]);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const monosEnabled = useSyncExternalStore(
    subscribeMonosEnabled,
    loadMonosEnabled,
    () => true,
  );
  const monosSnap = useSyncExternalStore(subscribeMonos, monosSnapshot);
  // A deleted Mono, or Monos turned off, drop their tabs.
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

  const workspaceNavigation = useWorkspaceNavigation({
    project: projectCwd,
    activeTabId,
    tabs,
    sessions,
    pins: workspacePins.current,
    tabWorkspace,
    moveSession: (id, tree, isCurrent) =>
      onWorktreeChange(id, tree, false, isCurrent),
    activateTab: (id) => {
      if (tabsRef.current.some((tab) => tab.id === id)) {
        activateTab(id, undefined, "workspace");
      } else {
        // A newly created tab has not rendered into tabsRef yet.
        closeMonoView();
        setActiveTabIdState(id);
        setComposerFocused(true);
      }
    },
    createTab: (project, focus) => createWorkspaceTab(project, focus),
  });
  // Every ordinary tab activation supersedes an unfinished workspace request,
  // including opening a session in the same tab or selecting a project.
  const setActiveTabId = useCallback(
    (id: string) => {
      workspaceNavigation.cancel();
      closeMonoView();
      setActiveTabIdState(id);
    },
    [workspaceNavigation.cancel, closeMonoView],
  );

  const projectCwdRef = useRef(projectCwd);
  projectCwdRef.current = projectCwd;
  const searchViewOpenRef = useRef(searchViewOpen);
  searchViewOpenRef.current = searchViewOpen;
  const inboxViewOpenRef = useRef(inboxViewOpen);
  inboxViewOpenRef.current = inboxViewOpen;
  const foregroundSurfaceRef = useRef<{
    workspaceVisible: boolean;
    standaloneSessionId?: string;
    /** A session shown beside the Mono's chat. */
    sideSessionId?: string;
  }>({ workspaceVisible: true });
  foregroundSurfaceRef.current = {
    workspaceVisible:
      !searchViewOpen &&
      !inboxViewOpen &&
      !notesViewOpen &&
      !automationsViewOpen &&
      !settingsOpen &&
      !monoViewId,
    standaloneSessionId: inboxViewOpen
      ? inboxAskPortal?.sessionId
      : !searchViewOpen &&
          !notesViewOpen &&
          !automationsViewOpen &&
          !settingsOpen
        ? (monoViewId ?? undefined)
        : undefined,
    sideSessionId:
      !inboxViewOpen &&
      !searchViewOpen &&
      !notesViewOpen &&
      !automationsViewOpen &&
      !settingsOpen
        ? shownMonoSessionId
        : undefined,
  };
  const notesViewOpenRef = useRef(notesViewOpen);
  notesViewOpenRef.current = notesViewOpen;
  const automationsViewOpenRef = useRef(automationsViewOpen);
  automationsViewOpenRef.current = automationsViewOpen;
  const settingsOpenRef = useRef(settingsOpen);
  settingsOpenRef.current = settingsOpen;
  const sessionNavigationIdsRef = useRef<readonly string[]>([]);
  useEffect(() => {
    const liveSessionIds = new Set(sessions.map((session) => session.id));
    for (const [key, request] of btwRequestsRef.current) {
      if (liveSessionIds.has(request.sessionId)) continue;
      request.controller.abort();
      btwRequestsRef.current.delete(key);
    }
  }, [sessions]);

  useEffect(
    () => () => {
      for (const request of btwRequestsRef.current.values()) {
        request.controller.abort();
      }
      btwRequestsRef.current.clear();
      void stopHarnessTextPrompts();
    },
    [],
  );

  useEffect(() => {
    if (!notesEnabled) setNotesViewOpen(false);
  }, [notesEnabled]);

  useEffect(
    () =>
      preloadNavigationWhenIdle([
        InboxView.preload,
        LinkedWorkItemPanel.preload,
        AutomationsView.preload,
        listAutomations,
        ...(notesEnabled ? [NotesView.preload, loadNotes] : []),
      ]),
    [notesEnabled],
  );

  const projectReturnRef = useRef<ProjectReturnMemory>(
    resumed?.projectReturnMemory ?? new Map(),
  );
  const readProjectReturnMemory = useCallback(() => {
    projectReturnRef.current = reconcileProjectReturn({
      memory: projectReturnRef.current,
      tabs: tabsRef.current,
      sessions: sessionsRef.current,
      activeTabId: activeTabIdRef.current,
    });
    return projectReturnRef.current;
  }, []);
  useEffect(() => {
    readProjectReturnMemory();
  }, [activeTabId, tabs, sessions, readProjectReturnMemory]);

  const tabVisitRef = useRef(emptyTabVisitHistory(activeTabId));
  const tabVisitFromHistoryRef = useRef(false);
  const [tabVisitNav, setTabVisitNav] = useState({
    canBack: false,
    canForward: false,
  });
  const turnGen = useRef(new Map<string, number>());
  const editedResends = useRef(createEditedResendCoordinator()).current;
  const lastPersisted = useRef(new Map<string, string>());
  const lastBoundProvider = useRef(new Map<string, string>());
  const lastPersistedUserBlock = useRef(new Map<string, string>());
  const inFlightSyncKey = useRef<string | null>(null);
  const sawInFlight = useRef(false);
  const workspaceSyncKey = useRef<string | null>(null);
  const observedSessions = useRef(new Map<string, Session>());
  const pendingPersist = useRef(new Map<string, Session>());
  const removingSessionIds = useRef(new Set<string>());
  const saveConflicts = useRef(new Set<string>());
  // Sessions whose last autosave failed for a reason other than a
  // cross-window conflict; warned once so the retry stays quiet.
  const saveFailures = useRef(new Set<string>());
  const loadedSessionCache = useRef(new Map<string, Session>());
  const sessionLoads = useRef(new Map<string, Promise<Session | null>>());
  const sessionLoadEpochs = useRef(new Map<string, number>());
  const openingSessionIds = useRef(new Set<string>());
  const activeSessionPrefetch = useRef<Promise<Session | null> | null>(null);
  const [transcriptPool] = useState(() => new TranscriptPool());
  // Visible output advances per frame; hidden streams keep their own cadence.
  const [harnessEvents] = useHarnessEvents({
    tabsRef,
    activeTabIdRef,
    foregroundSurfaceRef,
    setHistory,
    sessionState,
  });
  const skipForgetSessionIds = useRef(new Set<string>());
  const importedSessionsApplied = useRef(false);
  const projectLocationSyncs = useRef(
    new Map<string, ReturnType<typeof synchronizeProjectLocation>>(),
  );
  const submitAfterProjectSyncRef = useRef<Submit>(() => false);

  useEffect(() => {
    for (const project of recents) {
      void rememberProjectLocation(project.path).catch(() => undefined);
    }
  }, [recents]);

  useEffect(() => {
    if (importedSessionsApplied.current) return;
    const imported = windowTransfer?.sessions ?? resumed?.sessions;
    if (!imported?.length) return;
    importedSessionsApplied.current = true;
    for (const session of imported) {
      observedSessions.current.set(session.id, session);
      lastPersisted.current.set(session.id, persistFingerprint(session));
      const userId = lastUserBlockId(session);
      if (userId) lastPersistedUserBlock.current.set(session.id, userId);
      if (session.providerSessionId) {
        lastBoundProvider.current.set(session.id, session.providerSessionId);
      }
    }
  }, [windowTransfer, resumed]);

  const flushHarnessEvents = harnessEvents.flush;
  const flushForegroundHarnessEvents = harnessEvents.flushForeground;

  const stopSessionForRemoval = useCallback(
    async (sessionId: string): Promise<Session | undefined> => {
      await orchestrator.stopForSession(sessionId);
      const open = sessionsRef.current.find(
        (session) => session.id === sessionId,
      );
      if (!open?.busy) return open;

      turnGen.current.set(sessionId, (turnGen.current.get(sessionId) ?? 0) + 1);
      flushHarnessEvents();
      await Promise.all(
        sessionChildHarnesses(open).map(async (harness) => {
          await cancelHarnessTurn(harness, sessionId).catch(() => undefined);
          await stopHarnessSession(harness, sessionId);
        }),
      );
      await finishSessionTurn(sessionId, sessionWorkCwd(open));
      flushHarnessEvents();
      return sessionsRef.current.find((session) => session.id === sessionId);
    },
    [flushHarnessEvents],
  );

  const enqueueHarnessEvent = harnessEvents.enqueue;

  useEffect(() => {
    if (resumed?.sessions.length) bindResumedSessions(resumed.sessions);
    const stopBridge = startHarnessBridge();
    const reap = () => {
      if (isAppQuitting()) return;
      void persistQuitState(
        sessionsRef.current,
        tabsRef.current,
        activeTabIdRef.current,
        projectCwdRef.current,
        readProjectReturnMemory(),
        "unload",
        projectTerminalsRef.current,
        lastDockSideRef.current ?? undefined,
      ).finally(() => {
        void reapWindowRuntime(
          sessionsRef.current,
          tabsRef.current,
          projectTerminalsRef.current,
        );
      });
    };
    window.addEventListener("pagehide", reap);
    window.addEventListener("beforeunload", reap);
    return () => {
      window.removeEventListener("pagehide", reap);
      window.removeEventListener("beforeunload", reap);
      stopBridge();
      harnessEvents.cancelScheduled();
    };
  }, [resumed, readProjectReturnMemory, harnessEvents]);

  useEffect(() => {
    void probeHarnessAvailability();
    // Only the harnesses already in this window. Probing every installed CLI
    // at boot left unused agents running in the background.
    const harnesses = [
      ...new Set(sessionsRef.current.map((session) => session.harness)),
    ];
    void refreshHarnessCatalogs(harnesses).then(() => {
      setSessions((prev) =>
        prev.map((session) => {
          if (!isLiveHarness(session.harness)) return session;
          const resolved = resolveModel(session.harness, session.model);
          const modelSettings = mergeModelSettings(
            resolved,
            session.modelSettings,
          );
          if (resolved.id !== session.model && !isBlankSession(session)) {
            // A live catalog that does not list the model a saved
            // conversation used is not a reason to move that session to
            // another model; it may come back when the provider reports it.
            return session;
          }
          if (
            resolved.id === session.model &&
            sameSettings(modelSettings, session.modelSettings)
          ) {
            return session;
          }
          return { ...session, model: resolved.id, modelSettings };
        }),
      );
    });
  }, []);

  // A blank tab saved before its provider was hidden must not resurrect that
  // provider on reopen. Retarget it once the installer probe or the provider
  // settings settle; a conversation keeps the provider it actually used.
  useEffect(() => {
    let cancelled = false;
    const repair = () => {
      if (cancelled) return;
      setSessions((prev) => {
        let changed = false;
        const next = prev.map((session) => {
          const repaired = repairBlankSessionProvider(
            session,
            isBlankSession(session),
          );
          if (repaired === session) return session;
          if (
            repaired.harness === session.harness &&
            repaired.model === session.model
          ) {
            return session;
          }
          changed = true;
          return repaired;
        });
        return changed ? next : prev;
      });
    };
    repair();
    void probeHarnessAvailability().then(repair);
    const stop = [
      subscribeHarnessAvailability(repair),
      subscribePickerVisibility(repair),
      subscribeProjectProviders(repair),
    ];
    return () => {
      cancelled = true;
      for (const unsubscribe of stop) unsubscribe();
    };
  }, [setSessions]);

  // A stale id falls back within the project, never to another project's tab.
  const activeTab =
    tabs.find((t) => t.id === activeTabId) ??
    filterTabsForProject(tabs, sessions, projectCwd)[0] ??
    tabs[0];
  const active =
    sessions.find((session) => session.id === activeTab?.focusedId) ??
    sessions.find(
      (session) => activeTab && leafIds(activeTab.layout).includes(session.id),
    );
  const monoViewSession = monoViewId
    ? sessions.find((session) => session.id === monoViewId)
    : undefined;
  const monoCovers = !!monoViewId;
  // The open Mono's title tab, in the inset layout.
  const monoViewTabId = useMemo(() => {
    const monoId = monoViewId ? monoForSession(monoViewId)?.id : undefined;
    return monoId ? monoTabId(monoId) : undefined;
    // The roster is read through its snapshot.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [monoViewId, monosSnap]);
  const {
    panels: linkedWorkItemPanels,
    activePanel: activeLinkedWorkItemPanel,
    requestRef: linkedWorkItemPanelRequest,
    addPanel: addLinkedWorkItemPanel,
    closePanel: closeLinkedWorkItemPanel,
    dismissPanel: dismissLinkedWorkItemPanel,
  } = useLinkedWorkItemPanels({ tabs, activeTab });

  const sessionDefaults = active ?? sessions[0];

  useEffect(() => {
    const openSessionForAddToChat = (event: Event) => {
      const detail = (event as CustomEvent<AddToChatRequest>).detail;
      if (!detail?.text) return;

      const result = applyAddToChatRequest({
        sessions: sessionsRef.current,
        tabs: tabsRef.current,
        activeTabId: activeTabIdRef.current,
        projectCwd: projectCwdRef.current,
        fallbackCwd: sessionDefaults?.cwd,
        defaultRuntimeMode: sessionDefaults?.runtimeMode,
        text: detail.text,
        mode: detail.mode,
      });
      if (!result) return;

      sessionsRef.current = result.sessions;
      tabsRef.current = result.tabs;
      setSessions(result.sessions);
      setTabs(result.tabs);
      setActiveTabId(result.activeTabId);
      setProjectTerminalFocused(false);
      setComposerFocused(true);
    };

    window.addEventListener(ADD_TO_CHAT_EVENT, openSessionForAddToChat);
    return () =>
      window.removeEventListener(ADD_TO_CHAT_EVENT, openSessionForAddToChat);
  }, [sessionDefaults?.cwd, sessionDefaults?.runtimeMode]);

  const activeSkillContext = active
    ? nativeSkillContextForSession(active)
    : null;
  const activeSkillCwd = activeSkillContext?.cwd;

  useEffect(() => {
    if (!activeSkillContext || !activeSkillCwd) return;
    warmNativeSkills(activeSkillContext);
  }, [activeSkillCwd, active?.id, active?.harness]);

  const activeFile = activeTab ? focusedFileTab(activeTab) : undefined;
  // A Mono belongs to no project, so its view keeps the project in place.
  const sidebarCwd =
    activeFile?.projectCwd ?? activeFile?.cwd ?? active?.cwd ?? projectCwd;
  const sidebarCwdRef = useRef(sidebarCwd);
  sidebarCwdRef.current = sidebarCwd;
  // Each inset space is one project, so its Inbox, Notes and Automations (and
  // the Inbox dot) show that project's items; the classic layout shows all.
  const appViewScope =
    insetLayout && looksLikeProject(sidebarCwd) ? sidebarCwd : undefined;
  const [sidebarTabSelection, setSidebarTabSelection] = useState<{
    project: string;
    tab: SidebarTabId;
  }>(() => ({
    project: pathKey(sidebarCwd),
    tab: loadProjectSidebarTab(sidebarCwd),
  }));
  const sidebarTab =
    sidebarTabSelection.project === pathKey(sidebarCwd)
      ? sidebarTabSelection.tab
      : loadProjectSidebarTab(sidebarCwd);
  const setSidebarTab = useCallback(
    (tab: SidebarTabId, project?: string) => {
      // Inset: Explorer and Changes open in the right panel; the sidebar stays
      // on the sessions.
      if (insetLayoutRef.current && (tab === "files" || tab === "changes")) {
        showRightPanel(tab);
        return;
      }
      const cwd = project ?? sidebarCwdRef.current;
      saveProjectSidebarTab(cwd, tab);
      setSidebarTabSelection({
        project: pathKey(cwd),
        tab: tab === "inbox" ? "sessions" : tab,
      });
    },
    [showRightPanel],
  );
  const sidebarCwdKey =
    sidebarCwd && sidebarCwd !== "~" ? normalizeProjectPath(sidebarCwd) : null;
  const historyFailed =
    sidebarCwdKey != null && historyErrorCwd === sidebarCwdKey;
  // True from the very first frame that shows a project we have never listed,
  // so the sidebar can stay blank instead of flashing "No sessions yet".
  const historyPending =
    sidebarCwdKey != null &&
    !loadedProjects.has(sidebarCwdKey) &&
    !historyFailed;
  const gitCwd =
    activeFile?.cwd ?? (active ? sessionWorkCwd(active) : sidebarCwd);
  const terminalCwd = newTerminalCwd({
    activeFile,
    session: active,
    fallback: sidebarCwd,
  });
  const gitCwdBranches = useProjectBranches(
    gitCwd,
    Boolean(gitCwd) && gitCwd !== "~" && !isRemoteProjectPath(sidebarCwd),
  );
  const explorerRootLabel =
    active?.worktreeCwd && sameProjectPath(gitCwd, sessionWorkCwd(active))
      ? active.branch || gitCwdBranches?.current || undefined
      : undefined;
  const remoteFilesProject = remoteProjectFor(sidebarCwd);
  // The host checkout the remote tab is aimed at — the attached session's
  // work path or a worktree picked before the first message.
  const remoteTabCheckout = remoteFilesProject
    ? remoteTabCwd(sidebarCwd, active?.id)
    : undefined;
  const filesCwd = remoteFilesProject
    ? isRemoteProjectPath(gitCwd)
      ? gitCwd
      : remotePath(
          remoteFilesProject.environmentId,
          remoteTabCheckout ??
            (gitCwd && gitCwd !== sidebarCwd ? gitCwd : remoteFilesProject.cwd),
        )
    : gitCwd;
  // Git follows the session's own work path (a linked worktree included),
  // never the terminal-following files cwd: a remote session working in a
  // separate worktree diffed the main checkout and showed "No file changes".
  const gitRootCwd = remoteFilesProject
    ? remoteSessionGitCwd(
        remoteFilesProject,
        gitCwd,
        sidebarCwd,
        remoteTabCheckout,
      )
    : gitCwd;
  const gitCwdRef = useRef(gitRootCwd);
  gitCwdRef.current = gitRootCwd;
  const projectBranches = useProjectBranches(
    sidebarCwd,
    Boolean(sidebarCwd) && sidebarCwd !== "~",
  );

  const nextBusySessionIds = useMemo(() => {
    const ids = new Set<string>();
    for (const session of sessions) {
      if (session.busy) {
        ids.add(session.id);
        if (session.orchestrationLeadId) ids.add(session.orchestrationLeadId);
      }
    }
    return ids;
  }, [sessions]);
  const busySessionIdsRef = useRef(nextBusySessionIds);
  if (!setsEqual(busySessionIdsRef.current, nextBusySessionIds)) {
    busySessionIdsRef.current = nextBusySessionIds;
  }
  const busySessionIds = busySessionIdsRef.current;

  // The popover blur re-composites on every repaint behind it. While a turn
  // streams, the transcript under an open menu repaints constantly and
  // WebKitGTK stutters, so the glass drops to a smaller radius for exactly
  // that window (html.has-chat-background.is-turn-active in index.css).
  // Idle menus keep the full radius; the glass never goes solid.
  useEffect(() => {
    document.documentElement.classList.toggle(
      "is-turn-active",
      busySessionIds.size > 0,
    );
    return () => document.documentElement.classList.remove("is-turn-active");
  }, [busySessionIds]);

  /** Probe the active session's harness for its live model catalog whenever
   * the active harness changes. Catalogs load lazily (probing spawns a CLI
   * process) and the boot refresh runs before restored sessions land, so a
   * fresh session would otherwise show only the built-in fallback model
   * until the picker happened to be opened. Idempotent: refreshHarnessCatalogs
   * dedupes via hasLiveCatalog and its inflight map. */
  const activeHarness = active?.harness;
  useEffect(() => {
    if (!activeHarness || !isLiveHarness(activeHarness)) return;
    void refreshHarnessCatalogs([activeHarness]);
  }, [activeHarness]);

  // The footer's usage follows what is in view: under the inset layout a
  // Mono's tab keeps the footer, which then reads the Mono's model.
  const usageSource = insetLayout && monoViewSession ? monoViewSession : active;
  const usageProviders = useMemo(() => {
    if (!usageSource) return [];
    if (usageSource.harness === "opencode") return ["opencode" as const];
    return [];
  }, [usageSource?.harness]);
  const usageSession = useMemo(() => {
    if (!usageSource) return undefined;
    return {
      id: usageSource.id,
      harness: usageSource.harness,
      model: usageSource.model,
      authRequired: latestTurnNeedsHarnessLogin(usageSource.blocks),
    };
  }, [
    usageSource?.id,
    usageSource?.harness,
    usageSource?.model,
    usageSource?.blocks,
    usageSource?.providerAccountId,
  ]);
  const runningTerminals = useMemo(
    () => collectRunningTerminals({ projectTerminals, projectCwd, tabs }),
    [projectCwd, projectTerminals, tabs],
  );
  const runningTerminalOpen = useMemo(
    () =>
      isRunningTerminalOpen({
        runningTerminals,
        currentProjectDock,
        activeTab,
      }),
    [activeTab, currentProjectDock, runningTerminals],
  );

  const nextApprovalSessionIds = useMemo(() => {
    const ids = new Set<string>();
    for (const session of sessions) {
      if (sessionNeedsInput(session)) {
        ids.add(session.id);
        if (session.orchestrationLeadId) ids.add(session.orchestrationLeadId);
      }
    }
    return ids;
  }, [sessions]);
  const approvalSessionIdsRef = useRef(nextApprovalSessionIds);
  if (!setsEqual(approvalSessionIdsRef.current, nextApprovalSessionIds)) {
    approvalSessionIdsRef.current = nextApprovalSessionIds;
  }
  const approvalSessionIds = approvalSessionIdsRef.current;

  const activeSessionId = inboxViewOpen
    ? inboxAskPortal?.sessionId
    : shownMonoSessionId && monoShownSessionFocused
      ? shownMonoSessionId
      : (monoViewSession?.id ?? active?.id);
  const activeSessionIdRef = useRef(activeSessionId);
  activeSessionIdRef.current = activeSessionId;

  // Sessions that belong in the UI: a habit's hidden run is not one of them,
  // and asks through its Mono's chat rather than on its own.
  const promptableSessions = useMemo(
    () => sessions.filter((session) => !session.ephemeral),
    [sessions],
  );
  useInputNotifications(promptableSessions, activeSessionId);

  // A deliverable is pinned from the explorer menu and shown under the turn
  // that produced it; the card's remove action takes it back out.
  useEffect(() => {
    const apply = (event: Event, remove: boolean) => {
      const detail = (event as CustomEvent<{ path?: string }>).detail;
      const path = detail?.path;
      const sessionId = activeSessionIdRef.current;
      if (!path || !sessionId) return;
      const latest = sessionsRef.current.find(
        (session) => session.id === sessionId,
      );
      if (!latest) return;
      const updated = remove
        ? removeDeliverable(latest, path)
        : addDeliverable(latest, path);
      if (updated === latest) return;
      sessionsRef.current = sessionsRef.current.map((session) =>
        session.id === sessionId ? updated : session,
      );
      setSessions(sessionsRef.current);
      if (!isHabitRun(sessionId)) void upsertSession(updated);
    };
    const onMark = (event: Event) => apply(event, false);
    const onRemove = (event: Event) => apply(event, true);
    window.addEventListener(MARK_DELIVERABLE_EVENT, onMark);
    window.addEventListener(REMOVE_DELIVERABLE_EVENT, onRemove);
    return () => {
      window.removeEventListener(MARK_DELIVERABLE_EVENT, onMark);
      window.removeEventListener(REMOVE_DELIVERABLE_EVENT, onRemove);
    };
  }, []);

  // A plan card asked for a revision. The block id names the session; the
  // token makes that session's composer arm Plan mode and take focus.
  useEffect(() => {
    const onAdjust = (event: Event) => {
      const blockId = (event as CustomEvent<{ blockId?: string }>).detail
        ?.blockId;
      if (!blockId) return;
      setSessions((prev) => {
        let changed = false;
        const next = prev.map((session) => {
          if (session.busy) return session;
          const block = session.blocks.find((entry) => entry.id === blockId);
          if (!block || block.role !== "plan") return session;
          changed = true;
          return {
            ...session,
            planAdjustToken: (session.planAdjustToken ?? 0) + 1,
          };
        });
        return changed ? next : prev;
      });
    };
    window.addEventListener(PLAN_ADJUST_EVENT, onAdjust);
    return () => window.removeEventListener(PLAN_ADJUST_EVENT, onAdjust);
  }, []);

  // Cache the OS decision so a turn ending later can skip a denied banner.
  useEffect(() => {
    if (loadNotificationsEnabled()) void probeNotificationPermission();
  }, []);
  const unseenFinishedIds = useUnseenFinishedSessions(
    sessions,
    busySessionIds,
    activeSessionId,
  );
  const monoSessionIds = useMemo(
    () =>
      new Set(
        listMonos().flatMap((mono) => (mono.sessionId ? [mono.sessionId] : [])),
      ),
    // The roster is read through its snapshot.
    [monosSnap],
  );
  // How many replies each Mono has that the user has not read, for the rail.
  const monoReplies = useUnseenReplyCounts(
    monoSessionIds,
    busySessionIds,
    activeSessionId,
  );

  const liveAgentRows = useMemo(
    () =>
      liveAgentsEnabled
        ? liveAgentsFromSessions(
            promptableSessions,
            unseenFinishedIds,
            new Set(
              listMonos().flatMap((mono) =>
                mono.sessionId ? [mono.sessionId] : [],
              ),
            ),
            t,
          )
        : [],
    [liveAgentsEnabled, promptableSessions, unseenFinishedIds, monosSnap, t],
  );
  // Rebuilt for every streamed batch; identity only moves when a row does.
  const liveAgents = useStableValue(liveAgentRows);

  const {
    hiddenApprovalToasts,
    reminderNoticesHeight,
    setReminderNoticesHeight,
    harnessUpdateHeight,
    setHarnessUpdateHeight,
    pressureChipHost,
    setPressureChipHost,
    onOpenWhatsNew,
    onDismissUpdate,
  } = useOverlayNotices({
    promptableSessions,
    activeTabId,
    tabs,
    composerFocused,
    monoViewId,
    monoCovers,
    setUpdateNotice,
    setWhatsNewVersion,
    t,
  });

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let disposed = false;
    void getCurrentWindow()
      .onFocusChanged(({ payload: focused }) => {
        setWindowFocused(focused);
        if (focused) {
          flushForegroundHarnessEvents();
          if (
            document.activeElement === document.body &&
            !projectTerminalFocusedRef.current &&
            !searchViewOpenRef.current &&
            !inboxViewOpenRef.current &&
            !notesViewOpenRef.current &&
            !automationsViewOpenRef.current &&
            !settingsOpenRef.current
          ) {
            setComposerFocused(true);
            setComposerFocusToken((token) => token + 1);
          }
        }
      })
      .then((fn) => {
        // listen() resolves asynchronously; a StrictMode cleanup can run before
        // that. Remove immediately if this effect is already gone.
        if (disposed) fn();
        else unlisten = fn;
      })
      .catch(logError);
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [flushForegroundHarnessEvents]);

  useEffect(() => {
    const onVisible = () => {
      // Flush on hiding too: WebKit can suspend a pending animation frame,
      // leaving the last output stranded until another event or activation.
      flushHarnessEvents();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [flushHarnessEvents]);

  useLayoutEffect(() => {
    // Catch up only the newly visible panes before paint. Other streams keep
    // their background timer instead of adding work to this tab switch.
    flushForegroundHarnessEvents();
  }, [
    activeTabId,
    monoViewId,
    inboxViewOpen,
    inboxAskPortal?.sessionId,
    shownMonoSessionId,
    searchViewOpen,
    notesViewOpen,
    automationsViewOpen,
    settingsOpen,
    flushForegroundHarnessEvents,
  ]);

  useWindowCloseGuard({
    dirtyFilesRef,
    sessionsRef,
    tabsRef,
    activeTabIdRef,
    projectCwdRef,
    projectTerminalsRef,
    lastDockSideRef,
    readProjectReturnMemory,
    flushHarnessEvents,
    keepWorkspaceTab,
  });

  const refreshHistory = useCallback(async (cwd: string) => {
    if (!cwd || cwd === "~") return;
    // `history` holds every visited project's rows and the sidebar filters it
    // by cwd, so a project loaded once paints from cache on the way back and
    // revalidates quietly underneath the cards already on screen. Whether the
    // first load is still pending is derived from `loadedProjects`, not
    // tracked here — a status set from this effect lands a render too late to
    // suppress the empty state.
    const key = normalizeProjectPath(cwd);
    setHistoryErrorCwd((prev) => (prev === key ? null : prev));
    try {
      const rows = await listSessionsByProject(cwd);
      if (cwd !== sidebarCwdRef.current) return;
      setHistory((current) => replaceProjectHistory(current, cwd, rows));
      setLoadedProjects((prev) =>
        prev.has(key) ? prev : new Set(prev).add(key),
      );
    } catch {
      if (cwd !== sidebarCwdRef.current) return;
      // A failed revalidate keeps the cached cards rather than replacing a
      // good list with an error.
      if (!loadedProjectsRef.current.has(key)) setHistoryErrorCwd(key);
    }
  }, []);

  const refreshSidebar = useCallback(() => {
    void refreshHistory(sidebarCwd);
  }, [refreshHistory, sidebarCwd]);

  useEffect(() => {
    void refreshHistory(sidebarCwd);
  }, [sidebarCwd, refreshHistory]);

  useEffect(() => {
    if (!inboxViewOpen) return;
    let cancelled = false;
    void listLinkedSessions()
      .then((rows) => {
        if (!cancelled) setStoredLinkedSessions(rows);
      })
      .catch(() => {
        // Already-loaded and live sessions still provide a useful fallback.
      });
    return () => {
      cancelled = true;
    };
  }, [inboxViewOpen]);

  useEffect(() => {
    prefetchProjectFiles(gitCwd);
  }, [gitCwd]);

  const { persistSession } = useSessionAutosave({
    sessionState,
    tabsRef,
    sidebarCwdRef,
    setHistory,
    refs: {
      lastPersisted,
      lastPersistedUserBlock,
      lastBoundProvider,
      saveConflicts,
      saveFailures,
      observedSessions,
      pendingPersist,
      removingSessionIds,
      switchingWorktrees,
    },
  });

  /** Sessions whose persisted context split was already requested once. */
  const contextHydrationTried = useRef(new Set<string>());

  // A session saved before prompt/cache/generation existed can recover the
  // split from the provider's last assistant step. Without this the popover
  // would stay on the old two-line reading until the next turn.
  useEffect(() => {
    for (const session of sessions) {
      if (
        session.harness !== "opencode" ||
        !session.providerSessionId ||
        session.busy ||
        session.worktreeRemoved ||
        session.context?.prompt !== undefined ||
        contextHydrationTried.current.has(session.id)
      ) {
        continue;
      }
      contextHydrationTried.current.add(session.id);
      void readOpenCodeSessionContext({
        cwd: sessionWorkCwd(session),
        providerSessionId: session.providerSessionId,
      })
        .then((context) => {
          if (!context) return;
          const current = sessionsRef.current.find(
            (entry) => entry.id === session.id,
          );
          if (
            !current ||
            current.context?.prompt !== undefined ||
            current.worktreeRemoved
          ) {
            return;
          }
          const next = sessionsRef.current.map((entry) =>
            entry.id === session.id
              ? applyHarnessEvent(entry, { type: "context", ...context })
              : entry,
          );
          sessionsRef.current = next;
          setSessions(next);
        })
        .catch(() => undefined);
    }
  }, [sessions, sessionsRef, setSessions]);

  useEffect(() => {
    const refs = inFlightRefs(sessions, tabs);
    if (refs.length > 0) sawInFlight.current = true;
    const key = inFlightSnapshotKey(refs);
    if (
      !shouldWriteInFlightSnapshot(
        key,
        refs,
        inFlightSyncKey.current,
        sawInFlight.current,
      )
    ) {
      return;
    }
    inFlightSyncKey.current = key;
    void replaceInFlightSessions(refs).catch(() => undefined);
  }, [sessions, tabs]);

  useEffect(() => {
    if (windowTransfer || !isPrimaryWindow()) return;
    const snapshot = collectWorkspaceSnapshot(
      tabs,
      sessions,
      activeTabId,
      projectCwd,
      reconcileProjectReturn({
        memory: projectReturnRef.current,
        tabs,
        sessions,
        activeTabId,
      }),
      projectTerminals,
      lastDockSide ?? undefined,
      keepWorkspaceTab,
    );
    const key = workspaceSnapshotKey(snapshot);
    if (workspaceSyncKey.current === key) return;
    // Mark the key only when the debounce fires. If a streaming batch
    // re-runs this effect first, the cleanup cancels the timer but the old
    // key is still unmarked, so the next run schedules the same write again.
    const timer = window.setTimeout(() => {
      workspaceSyncKey.current = key;
      void saveWorkspaceSnapshot(snapshot).catch(() => {
        // Let a later observation retry after a failed write.
        workspaceSyncKey.current = "";
      });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [
    tabs,
    sessions,
    activeTabId,
    projectCwd,
    projectTerminals,
    lastDockSide,
    windowTransfer,
    keepWorkspaceTab,
    projectWorktree?.path,
    workspaceNavigation.revision,
  ]);

  useEffect(() => {
    if (lastProjectPath()) return;
    void invokeCommand("default_cwd")
      .then((cwd) => {
        if (!looksLikeProject(cwd)) return;
        setProjectCwd(cwd);
        setRecents((prev) => (prev.length > 0 ? prev : rememberProject(cwd)));
        setSessions((prev) =>
          prev.map((s) => (s.cwd === "~" ? { ...s, cwd } : s)),
        );
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    setTabs((prev) => {
      let changed = false;
      const next = prev.map((tab) => {
        const isolated = isolateTerminalPanes(tab);
        if (isolated !== tab) changed = true;
        return isolated;
      });
      return changed ? next : prev;
    });
  }, [tabs]);

  // Tabs are views. Hidden idle sessions drop their child. A visible session
  // keeps its child for a few minutes after a turn so follow-ups stay instant,
  // then parks it and resumes on the next prompt.
  useIdleSessionDetach({
    sessions,
    sessionsRef,
    tabs,
    tabsRef,
    orchestrationRuns,
    liveAgentsEnabled,
    unseenFinishedIds,
    openingSessionIds,
    loadedSessionCache,
    skipForgetSessionIds,
    persistSession,
    setSessions,
  });

  const activateTab = useCallback(
    (
      id: string,
      paneId?: string,
      reason: "session" | "workspace" = "session",
    ) => {
      if (id !== activeTabIdRef.current) beginTabSwitch(id);
      closeMonoView();
      const tab = tabsRef.current.find((entry) => entry.id === id);
      const nextFocusedId =
        tab &&
        paneId &&
        (leafIds(tab.layout).includes(paneId) ||
          tab.editorPanes.some((entry) => entry.id === paneId) ||
          (tab.terminalPanes ?? []).some((entry) => entry.id === paneId))
          ? paneId
          : tab?.focusedId;

      if (reason === "workspace") setActiveTabIdState(id);
      else setActiveTabId(id);
      if (tab && nextFocusedId && nextFocusedId !== tab.focusedId) {
        setTabs((prev) =>
          prev.map((entry) =>
            entry.id === id
              ? { ...entry, focusedId: nextFocusedId, diffFocused: false }
              : entry,
          ),
        );
      }

      if (tab) {
        const focusedTab = nextFocusedId
          ? { ...tab, focusedId: nextFocusedId }
          : tab;
        const cwd = focusedWorkspaceTabCwd(focusedTab, sessionsRef.current);
        if (cwd && looksLikeProject(cwd)) {
          const normalized = normalizeProjectPath(cwd);
          if (!sameProjectPath(normalized, projectCwdRef.current)) {
            setProjectCwd(normalized);
            setRecents(rememberProject(normalized));
          }
        }
      }
      setComposerFocused(
        !!nextFocusedId &&
          sessionsRef.current.some((session) => session.id === nextFocusedId),
      );
    },
    [],
  );

  const commitTabVisit = useCallback((history: TabVisitHistory) => {
    tabVisitRef.current = history;
    const canBack = canTabVisitBack(history);
    const canForward = canTabVisitForward(history);
    setTabVisitNav((prev) =>
      prev.canBack === canBack && prev.canForward === canForward
        ? prev
        : { canBack, canForward },
    );
  }, []);

  useEffect(() => {
    const openIds = new Set(tabs.map((tab) => tab.id));
    let next = pruneTabVisitHistory(tabVisitRef.current, openIds, activeTabId);
    if (tabVisitFromHistoryRef.current) {
      tabVisitFromHistoryRef.current = false;
    } else if (next.current !== activeTabId) {
      next = recordTabVisit(next, activeTabId);
    }
    commitTabVisit(pruneTabVisitHistory(next, openIds, activeTabId));
  }, [activeTabId, commitTabVisit, tabs]);

  /** `cwd` scopes group inheritance: a tab from another project starts alone. */
  const insertBeside = useCallback(
    (
      prev: WorkspaceTab[],
      tab: WorkspaceTab,
      anchorId: string | undefined,
      cwd?: string,
    ) =>
      insertTabBesideActive(prev, tab, anchorId, (id) =>
        id === tab.id ? (cwd ? projectName(cwd) : undefined) : projectOfTab(id),
      ),
    [projectOfTab],
  );

  const insertBesideActive = useCallback(
    (prev: WorkspaceTab[], tab: WorkspaceTab, cwd?: string) =>
      insertBeside(prev, tab, activeTabIdRef.current, cwd),
    [insertBeside],
  );

  const appendTab = useCallback(
    (tab: WorkspaceTab, cwd?: string) => {
      setTabs((prev) => insertBesideActive(prev, tab, cwd));
    },
    [insertBesideActive],
  );

  const createWorkspaceTab = useCallback(
    (cwd: string, focus?: WorktreeFocus) => {
      const session = {
        ...newDefaultSession(cwd, sessionDefaults?.runtimeMode),
        ...(focus && !sameProjectPath(focus.path, cwd)
          ? { worktreeCwd: focus.path, branch: focus.branch ?? undefined }
          : {}),
      };
      const tab = newTab(session.id);
      setSessions((prev) => [...prev, session]);
      appendTab(tab, cwd);
      return tab.id;
    },
    [appendTab, sessionDefaults?.runtimeMode],
  );

  const onNew = useCallback(() => {
    setSearchViewOpen(false);
    setInboxViewOpen(false);
    setNotesViewOpen(false);
    setAutomationsViewOpen(false);
    const cwd = sidebarCwd;
    const session = newWorkspaceSession(cwd, sessionDefaults?.runtimeMode);
    const tab = newTab(session.id);
    setSessions((prev) => [...prev, session]);
    appendTab(tab, cwd);
    setActiveTabId(tab.id);
    setComposerFocused(true);
    return session.id;
  }, [appendTab, sessionDefaults?.runtimeMode, sidebarCwd]);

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

  const { onNext, onPrev, onVisitBack, onVisitForward, onActivate } =
    useTabNavigation({
      view: { monoViewIdRef },
      tabs: { tabsRef, activeTabId, activeTabIdRef, deckProjectTabs },
      history: { tabVisitRef, tabVisitFromHistoryRef, commitTabVisit },
      activateTab,
    });

  const onFocusPane = useCallback(
    (paneId: string) => {
      if (paneId === monoViewIdRef.current) {
        setMonoShownSessionFocused(false);
        setProjectTerminalFocused(false);
        setComposerFocused(true);
        return;
      }
      if (paneId === shownMonoSessionIdRef.current) {
        setMonoShownSessionFocused(true);
        setProjectTerminalFocused(false);
        setComposerFocused(true);
        return;
      }
      // Over the Mono, only its sidebar holds panes outside the workspace: a
      // launched session sliding away as another opens. Its late focus must
      // not close the Mono and send that session to its project.
      if (
        monoViewIdRef.current &&
        !tabsRef.current.some((tab) => leafIds(tab.layout).includes(paneId))
      )
        return;
      closeMonoView();
      if (
        tabsRef.current.find((tab) => tab.id === activeTabIdRef.current)
          ?.focusedId !== paneId
      )
        workspaceNavigation.cancel();
      setProjectTerminalFocused(false);
      if (inboxAskPortal?.sessionId === paneId) {
        setComposerFocused(true);
        return;
      }
      setTabs((prev) => {
        const selectedId = activeTabIdRef.current;
        const selected = prev.find((tab) => tab.id === selectedId);
        if (
          !selected ||
          (selected.focusedId === paneId && !selected.diffFocused)
        )
          return prev;
        return prev.map((tab) =>
          tab.id === selectedId
            ? { ...tab, focusedId: paneId, diffFocused: false }
            : tab,
        );
      });
      setComposerFocused(
        sessionsRef.current.some((session) => session.id === paneId),
      );
    },
    [inboxAskPortal, closeMonoView],
  );

  const {
    onSplit,
    onReorderTabs,
    onReorderFiles,
    onMovePane,
    onDetachPane,
    onFocusDir,
    onRatio,
  } = useWorkspacePaneMutations({
    activeTab,
    tabsRef,
    projectCwd,
    sessionDefaults,
    projectOfTab,
    closeMonoView,
    activateTab,
    onFocusPane,
    setSessions,
    setTabs,
    setComposerFocused,
    setProjectTerminalFocused,
  });

  const {
    onOpenDiff,
    onOpenMonoDiff,
    onCommitMonoChanges,
    onOpenWorkingTreeDiff,
    onOpenAllChanges,
    onOpenCommit,
  } = useDiffOpenHandlers({
    activeTabId,
    gitCwdRef,
    sessionsRef,
    sidebarCwdRef,
    setTabs,
    setSidebarTab,
    setComposerFocused,
    setMonoShownSession,
    setMonoOverviewDocument,
    setMonoChangesRequest,
    setMonoOverviewTab,
    setMonoOverviewOpen,
  });

  const onShowSourceControl = useCallback(() => {
    setSidebarTab("changes");
  }, []);

  const onToggleChanges = useCallback(() => {
    onShowSourceControl();
  }, [onShowSourceControl]);

  const {
    focusOpenSession,
    replaceBlankPaneWithSession,
    invalidateLoadedSession,
  } = useSessionFocusActions({
    tabsRef,
    sessionsRef,
    activeTabIdRef,
    loadedSessionCache,
    lastPersisted,
    openingSessionIds,
    sessionLoads,
    sessionLoadEpochs,
    setActiveTabId,
    setTabs,
    setSessions,
    setComposerFocused,
  });

  const {
    onPinHistorySession,
    onPinHistorySessions,
    onSetHistorySessionLinkedWorkItem,
  } = useHistorySessionMutations({
    sessionsRef,
    setSessions,
    history,
    setHistory,
    setStoredLinkedSessions,
    invalidateLoadedSession,
    dismissLinkedWorkItemPanel,
    refreshSidebar,
  });

  const loadStoredSession = useCallback(
    (sessionId: string): Promise<Session | null> => {
      const cached = loadedSessionCache.current.get(sessionId);
      if (cached) {
        // The cache owns closed sessions only. Transfer this reference into
        // live state instead of retaining a stale duplicate while it changes.
        loadedSessionCache.current.delete(sessionId);
        return Promise.resolve(cached);
      }

      const pending = sessionLoads.current.get(sessionId);
      if (pending) return pending;

      const epoch = sessionLoadEpochs.current.get(sessionId) ?? 0;
      const loading = readSession(sessionId)
        .then((loaded) => {
          if (
            !loaded ||
            removingSessionIds.current.has(sessionId) ||
            (sessionLoadEpochs.current.get(sessionId) ?? 0) !== epoch
          ) {
            return null;
          }
          // Freshly read from disk: this instance can autosave again.
          saveConflicts.current.delete(sessionId);
          return loaded;
        })
        .catch(() => null);
      sessionLoads.current.set(sessionId, loading);
      void loading.then(() => {
        if (sessionLoads.current.get(sessionId) === loading) {
          sessionLoads.current.delete(sessionId);
        }
      });
      return loading;
    },
    [],
  );

  const ensureOpenSession = useCallback(
    async (sessionId: string): Promise<Session | null> => {
      const open = sessionsRef.current.find(
        (session) => session.id === sessionId,
      );
      if (open) return open;

      openingSessionIds.current.add(sessionId);
      const restored = await loadStoredSession(sessionId);
      if (!restored || removingSessionIds.current.has(sessionId)) {
        openingSessionIds.current.delete(sessionId);
        void refreshHistory(sidebarCwd);
        return null;
      }
      loadedSessionCache.current.delete(sessionId);
      const appeared = sessionsRef.current.find(
        (session) => session.id === sessionId,
      );
      if (appeared) return appeared;
      if (
        !restored.worktreeRemoved &&
        restored.providerSessionId &&
        isLiveHarness(restored.harness)
      ) {
        bindHarnessSession(
          restored.harness,
          restored.id,
          restored.providerSessionId,
          sessionWorkCwd(restored),
          restored.providerAccountId,
          restored.blocks,
        );
      }
      lastPersisted.current.set(restored.id, persistFingerprint(restored));
      if (!sessionsRef.current.some((session) => session.id === restored.id)) {
        const next = [...sessionsRef.current, restored];
        sessionsRef.current = next;
        setSessions(next);
      }
      return restored;
    },
    [loadStoredSession, refreshHistory, sidebarCwd],
  );

  const { onAskInboxItem, onRestartInboxAsk } = useInboxAskSession({
    sessionsRef,
    openingInboxSessions,
    removingSessionIds,
    sidebarCwd,
    setSessions,
    setInboxAskPortal,
    stopSessionForRemoval,
  });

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
  const { sessionDeleteDialog, settleSessionDeleteDialog } = deleteDialog;

  const { onRemoveHistorySession } = useSessionRemovalTransaction({
    ...deleteDialog,
    sessionsRef,
    tabsRef,
    activeTabIdRef,
    dirtyFilesRef,
    loadedSessionCache,
    sessionLoads,
    pendingPersist,
    lastPersisted,
    removingSessionIds,
    switchingWorktrees,
    history,
    sidebarCwd,
    tabCloseScope,
    purgeProviderSession,
    purgeProviderSessionQuietly,
    stopSessionForRemoval,
    invalidateLoadedSession,
    refreshHistory,
    activateTab,
    setSessions,
    setTabs,
    setComposerFocused,
    setHistory,
    setStoredLinkedSessions,
    setDirtyFiles,
  });

  const {
    confirmSessionDelete,
    onArchiveHistorySession,
    onArchiveFocusedSession,
    onArchiveHistorySessions,
    onDeleteWorktreeSessions,
    onDeleteHistorySession,
    onDeleteMono,
    onDeleteHistorySessions,
    onArchiveTitleTab,
    onDeleteTitleTab,
  } = useSessionDeleteActions({
    ...deleteDialog,
    onRemoveHistorySession,
    onRemoveWorktree,
    archiveProviderSessionQuietly,
    removingSessionIds,
    sessionsRef,
    tabsRef,
    activeTabIdRef,
    projectTerminalFocusedRef,
    monoViewIdRef,
    searchViewOpenRef,
    inboxViewOpenRef,
    notesViewOpenRef,
    automationsViewOpenRef,
    settingsOpenRef,
    filePickerOpenRef,
    whatsNewVersionRef,
    lastMonoIdRef,
    history,
    setHistory,
    closeMonoView,
    t,
  });

  const {
    onCwdChange,
    onBranchChange,
    onWorkspaceModeChange,
    onWorktreeBaseChange,
  } = useSessionWorkspaceChanges({
    sessionsRef,
    setSessions,
    setProjectCwd,
    setRecents,
    setTabs,
    setComposerFocused,
    appendTab,
    projectOfTab,
    newTab,
    setActiveTabId,
    persistSession,
  });

  const { onWorktreeChange, onComposerWorktreeChange } = useWorktreeSwitch({
    t,
    orchestrator,
    sessionsRef,
    switchingWorktrees,
    removingWorktreePaths,
    removingSessionIds,
    pendingPersist,
    workspacePins,
    appendTab,
    setSessions,
    setActiveTabId,
    setComposerFocused,
    invalidateLoadedSession,
    refreshHistory,
  });

  const { onSelectProject, pickProject, onSelectWorkspace } =
    useProjectOpenActions({
      sessionsRef,
      tabsRef,
      activeTabIdRef,
      sidebarCwdRef,
      workspaceNavigation,
      readProjectReturnMemory,
      closeMonoView,
      onCwdChange,
      insertBeside,
      activateTab,
      setSessions,
      setTabs,
      setSearchViewOpen,
      setInboxViewOpen,
      setNotesViewOpen,
      setAutomationsViewOpen,
      setActiveTabId,
      setComposerFocused,
      setProjectCwd,
      setRecents,
    });

  const { onRemoveProject, onRestoreProject } = useProjectRemoval({
    activeTabId,
    sessionsRef,
    tabsRef,
    activeTabIdRef,
    projectCwdRef,
    loadedSessionCache,
    sessionLoads,
    pendingPersist,
    lastPersisted,
    turnGen,
    persistSession,
    invalidateLoadedSession,
    onSelectProject,
    setSessions,
    setTabs,
    setActiveTabId,
    setComposerFocused,
    setProjectCwd,
    setRecents,
    setSidebarTabSelection,
    setDirtyFiles,
    setProjectTerminals,
    setFailedProjectRemoval,
  });

  const { onFileMoved, onFileDeleted } = useProjectFileHandlers({
    tabsRef,
    setTabs,
    setDirtyFiles,
  });

  const applyProjectLocationChange = useCallback(
    async (from: string, to: string) => {
      await rebaseProjectSessions(from, to);
      rebaseCiRepairs(from, to);

      const nextSessions = sessionsRef.current.map((session) =>
        sameProjectPath(session.cwd, from) ? { ...session, cwd: to } : session,
      );
      sessionsRef.current = nextSessions;
      setSessions(nextSessions);
      for (const [id, session] of loadedSessionCache.current) {
        if (sameProjectPath(session.cwd, from)) {
          loadedSessionCache.current.set(id, { ...session, cwd: to });
        }
      }
      for (const [id, session] of pendingPersist.current) {
        if (sameProjectPath(session.cwd, from)) {
          pendingPersist.current.set(id, { ...session, cwd: to });
        }
      }
      setHistory((current) =>
        current.map((session) =>
          sameProjectPath(session.cwd, from)
            ? { ...session, cwd: to }
            : session,
        ),
      );
      setStoredLinkedSessions((current) =>
        current.map((session) =>
          sameProjectPath(session.cwd, from)
            ? { ...session, cwd: to }
            : session,
        ),
      );
      setLoadedProjects((current) => {
        const next = new Set(current);
        next.delete(normalizeProjectPath(from));
        next.add(normalizeProjectPath(to));
        return next;
      });

      if (sameProjectPath(projectCwdRef.current, from)) {
        projectCwdRef.current = to;
        setProjectCwd(to);
      }
      const nextDocks = projectTerminalsRef.current.map((dock) =>
        sameProjectPath(dock.projectPath, from)
          ? { ...dock, projectPath: to }
          : dock,
      );
      projectTerminalsRef.current = nextDocks;
      setProjectTerminals(nextDocks);
      rebaseProjectData(from, to);
      rebaseMonoProjects(from, to);
      setSidebarTabSelection((current) =>
        sameProjectPath(current.project, from)
          ? { ...current, project: pathKey(to) }
          : current,
      );
      setRecents(replaceProjectPath(from, to));
      onFileMoved(from, to);
      notifyDirsChanged();
    },
    [onFileMoved],
  );

  const onOpenFile = useFileOpenAction({
    gitCwdRef,
    sidebarCwdRef,
    tabsRef,
    activeTabIdRef,
    sessionsRef,
    insertBesideActive,
    activateTab,
    closeMonoView,
    requestEditorNavigation,
    setTabs,
    setActiveTabId,
    setProjectTerminalFocused,
    setComposerFocused,
  });

  const onOpenPlan = useCallback(
    (sessionId: string, blockId: string) => {
      const tab = tabsRef.current.find((entry) => entry.id === activeTabId);
      const session = sessionsRef.current.find(
        (entry) => entry.id === sessionId,
      );
      const block = session?.blocks.find((entry) => entry.id === blockId);
      if (!tab || !session || !block) return;
      const file = {
        ...newPlanTab(
          session.id,
          block.id,
          planTitle(block.text),
          sessionWorkCwd(session),
        ),
        ...(session.worktreeCwd ? { projectCwd: session.cwd } : {}),
      };
      setTabs((prev) =>
        prev.map((entry) =>
          entry.id === tab.id ? openEditorTab(entry, file) : entry,
        ),
      );
      setComposerFocused(false);
    },
    [activeTabId],
  );

  /** Open the session's commands beside the conversation, or close them. */
  const onPinFile = useCallback((fileId: string) => {
    setTabs((prev) => {
      const next = prev.map((tab) => pinEditorFile(tab, fileId));
      return next.some((tab, index) => tab !== prev[index]) ? next : prev;
    });
  }, []);

  const onFileDirtyChange = useCallback(
    (fileId: string, dirty: boolean) => {
      // An edited preview must not be replaced by the next click.
      if (dirty) onPinFile(fileId);
      setDirtyFiles((prev) => {
        if (prev.has(fileId) === dirty) return prev;
        const next = new Set(prev);
        if (dirty) next.add(fileId);
        else next.delete(fileId);
        return next;
      });
    },
    [onPinFile],
  );

  /** The editor reports 0 as it unmounts, so closed tabs drop out on their own. */
  const onFileErrorCountChange = useCallback(
    (fileId: string, count: number) => {
      setFileErrorCounts((prev) => {
        if ((prev.get(fileId) ?? 0) === count) return prev;
        const next = new Map(prev);
        if (count > 0) next.set(fileId, count);
        else next.delete(fileId);
        return next;
      });
    },
    [],
  );

  const onSelectFileSurface = useCallback((paneId: string, fileId: string) => {
    closeMonoView();
    setTabs((prev) =>
      prev.map((tab) => {
        const found = findSurfacePane(tab, paneId);
        if (!found) return tab;
        return withSurfacePanes(
          { ...tab, focusedId: paneId },
          found.kind,
          surfacePanes(tab, found.kind).map((pane) =>
            pane.id === paneId ? { ...pane, activeFileId: fileId } : pane,
          ),
        );
      }),
    );
    setComposerFocused(false);
  }, []);

  const { onModelChange, onModelSettingsChange, onRuntimeModeChange } =
    useSessionChoiceHandlers({
      sessions: { ref: sessionsRef, set: setSessions },
      persistSession,
      enqueueHarnessEvent,
    });

  const onSaveDraft = useCallback(
    (
      sessionId: string,
      text: string,
      attachments: Attachment[] = [],
      appRequestId?: string,
    ) => {
      const current = sessionsRef.current.find(
        (session) => session.id === sessionId,
      );
      if (current && remoteProjectFor(current.cwd))
        return !!remoteSessionActions(sessionId)?.saveDraft(text, attachments);
      if (
        !current ||
        current.busy ||
        sessionDraftBlock(current) ||
        current.inboxAsk ||
        current.worktreeRemoved ||
        (!text.trim() && attachments.length === 0)
      ) {
        return false;
      }
      const placeholderTitle = canReplaceSessionTitle(
        current.title,
        current.harness,
        HARNESS_LABEL[current.harness],
      );
      const title = placeholderTitle
        ? titleFromPrompt(text, current.harness, attachments)
        : current.title;
      setSessions((prev) =>
        prev.map((session) =>
          session.id === sessionId && !sessionDraftBlock(session)
            ? {
                ...session,
                title,
                blocks: [
                  ...session.blocks,
                  {
                    id: crypto.randomUUID(),
                    role: "user",
                    text,
                    ...(attachments.length > 0 ? { attachments } : {}),
                    draft: true,
                    ...(appRequestId ? { appRequestId } : {}),
                  },
                ],
              }
            : session,
        ),
      );
      return true;
    },
    [],
  );

  const onRemoveDraft = useCallback(
    (sessionId: string, draftBlockId: string) => {
      const current = sessionsRef.current.find(
        (session) => session.id === sessionId,
      );
      if (!current) return false;
      const withoutDraft = removeSessionDraft(current, draftBlockId);
      if (!withoutDraft) return false;

      if (!shouldPersistSession(withoutDraft)) {
        pendingPersist.current.delete(sessionId);
        lastPersisted.current.delete(sessionId);
        lastPersistedUserBlock.current.delete(sessionId);
        invalidateLoadedSession(sessionId);
        setHistory((history) =>
          history.filter((session) => session.id !== sessionId),
        );
        setStoredLinkedSessions((history) =>
          history.filter((session) => session.id !== sessionId),
        );
        void discardDraftSessionRecord(sessionId).catch(() => undefined);
      }

      setSessions((sessions) =>
        sessions.map((session) =>
          session.id === sessionId
            ? (removeSessionDraft(session, draftBlockId) ?? session)
            : session,
        ),
      );
      return true;
    },
    [invalidateLoadedSession],
  );

  const { submitSession } = useSessionSubmit({
    state: { sessionsRef, setSessions },
    refs: {
      activeSessionIdRef,
      removingSessionIds,
      removingWorktreePaths,
      switchingWorktrees,
      stopSettlingRef,
      turnGen,
      projectLocationSyncs,
    },
    flows: {
      applyProjectLocationChange,
      dismissNoticesForContinuedSession,
      enqueueHarnessEvent,
      flushHarnessEvents,
      submitAfterProjectSyncRef,
    },
    editing: { editedResends },
    workspace: { workspaceNavigation, workspacePins },
    helpers: { trackSessionEdits, nudgeWorkspace, nudgeOpenEditors },
  });
  submitAfterProjectSyncRef.current = submitSession;
  // Interactive callers use the immediate result to clear their composer. The
  // queued-launch receiver uses submitSession to await the actual acceptance.
  const onSubmit = useCallback(
    (...args: Parameters<Submit>): boolean => {
      // Reject before async preparation can make the composer clear its draft.
      if (workspaceNavigation.isSwitching(args[0])) return false;
      const result = submitSession(...args);
      if (typeof result === "boolean") return result;
      // Deferred errors have already been displayed by submitAfterProjectSync.
      // A false/rejected acceptance must put the prompt and attachments back.
      void result
        .then((accepted) => {
          if (!accepted) args[3]?.onDeferredRejected?.();
        })
        .catch(() => args[3]?.onDeferredRejected?.());
      return true;
    },
    [submitSession],
  );

  // A task card asked to keep going after its turn ended. The block id names
  // the session, so a click never wins a race with a session switch.
  useEffect(() => {
    const onContinue = (event: Event) => {
      const blockId = (event as CustomEvent<{ blockId?: string }>).detail
        ?.blockId;
      if (!blockId) return;
      const session = sessionsRef.current.find(
        (entry) =>
          !entry.busy &&
          entry.blocks.some(
            (block) => block.id === blockId && block.role === "tasks",
          ),
      );
      if (!session) return;
      onSubmit(session.id, t("tasks.continue_message"), []);
    };
    window.addEventListener(TASK_CONTINUE_EVENT, onContinue);
    return () => window.removeEventListener(TASK_CONTINUE_EVENT, onContinue);
  }, [onSubmit, t]);

  // A settled task card can be dismissed when the model left it behind. The
  // block is only the user's view of the harness todo list, so dropping it
  // never changes the runtime's own state.
  useEffect(() => {
    const onDismiss = (event: Event) => {
      const blockId = (event as CustomEvent<{ blockId?: string }>).detail
        ?.blockId;
      if (!blockId) return;
      const session = sessionsRef.current.find((entry) =>
        entry.blocks.some(
          (block) => block.id === blockId && block.role === "tasks",
        ),
      );
      if (!session) return;
      const next = sessionsRef.current.map((entry) =>
        entry.id === session.id
          ? {
              ...entry,
              blocks: entry.blocks.filter((block) => block.id !== blockId),
            }
          : entry,
      );
      sessionsRef.current = next;
      setSessions(next);
    };
    window.addEventListener(TASK_DISMISS_EVENT, onDismiss);
    return () => window.removeEventListener(TASK_DISMISS_EVENT, onDismiss);
  }, [setSessions]);

  // onApproval is created once; it reaches the current helper through this.
  const decideMonoBlockRef = useRef<
    (
      monoId: string,
      blockId: string,
      decided: "allow" | "always" | "deny" | "cancelled",
    ) => void
  >(() => {});
  /** Adds a block to a Mono's chat outside any turn, once no reply is streaming. */
  const appendToMono = (
    monoId: string,
    block: Block,
    then?: (mono: Session) => void,
    attempt = 0,
  ) => {
    const mono = sessionsRef.current.find((session) => session.id === monoId);
    if (!mono) return;
    if (mono.busy && attempt < 120) {
      window.setTimeout(
        () => appendToMono(monoId, block, then, attempt + 1),
        5_000,
      );
      return;
    }
    const next: Session = { ...mono, blocks: [...mono.blocks, block] };
    sessionsRef.current = sessionsRef.current.map((session) =>
      session.id === monoId ? next : session,
    );
    setSessions(sessionsRef.current);
    persistSession(next);
    then?.(next);
  };
  const decideMonoBlock = (
    monoId: string,
    blockId: string,
    decided: "allow" | "always" | "deny" | "cancelled",
  ) => {
    const decide = (session: Session) =>
      session.id === monoId
        ? {
            ...session,
            blocks: session.blocks.map((block) =>
              block.id === blockId && block.approval
                ? { ...block, approval: { ...block.approval, decided } }
                : block,
            ),
          }
        : session;
    sessionsRef.current = sessionsRef.current.map(decide);
    setSessions(sessionsRef.current);
    persistSession(
      sessionsRef.current.find((session) => session.id === monoId),
    );
  };
  decideMonoBlockRef.current = decideMonoBlock;

  useMonoHabits({
    sessions: () => sessionsRef.current,
    open: async (id) => (await ensureOpenSession(id)) ?? undefined,
    add: (session) => {
      sessionsRef.current = [...sessionsRef.current, session];
      setSessions(sessionsRef.current);
    },
    run: (id, prompt) =>
      new Promise((resolve) => {
        void submitWithSettlement({
          submit: (onSettled) => submitSession(id, prompt, [], { onSettled }),
          onSettled: resolve,
          rejectionMessage: t("app.gate.run.start_failed"),
        });
      }),
    remove: async (id) => {
      const open = await stopSessionForRemoval(id);
      if (open) {
        if (open.ephemeral) await discardHarnessSession(open.harness, id);
        await Promise.all(
          sessionChildHarnesses(open).map((harness) =>
            forgetHarnessSession(harness, id),
          ),
        );
      }
      await deleteSession(id, []);
      sessionsRef.current = sessionsRef.current.filter(
        (session) => session.id !== id,
      );
      setSessions(sessionsRef.current);
    },
    post: (monoId, habit, text, name, artifacts, launches) =>
      appendToMono(
        monoId,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          text,
          monoHabit: { id: habit.id, name: habit.name, at: Date.now() },
          ...(artifacts?.length ? { artifactCards: artifacts } : {}),
          ...(launches?.length ? { monoSpawnedSessions: launches } : {}),
        },
        (posted) => {
          monoReplies.noteReply(monoId);
          void announceSessionFinished(
            { ...posted, title: name },
            monoId === activeSessionIdRef.current,
          );
        },
      ),
    // The chat shows it like any approval, and the usual approval banner
    // fires for the Mono; the answer is routed back in onApproval.
    askApproval: (monoId, habit, runId, block) => {
      const blockId = crypto.randomUUID();
      const requestId = relayApproval({
        monoId,
        runId,
        requestId: block.approval!.requestId,
        blockId,
      });
      appendToMono(monoId, {
        id: blockId,
        role: "approval",
        text: block.text,
        ...(block.tool ? { tool: block.tool } : {}),
        approval: { requestId },
        monoHabit: { id: habit.id, name: habit.name, at: Date.now() },
      });
    },
    endApprovals: (runId) => {
      for (const relay of dropRelays(runId))
        decideMonoBlock(relay.monoId, relay.blockId, "cancelled");
    },
  });

  const automationSessionReservations = useRef(new Set<string>());
  const automationRecoveryRef = useRef<Promise<void> | null>(null);
  const automationRecoveryCutoffRef = useRef(Date.now());

  const launchAutomation = useCallback(
    async (
      automation: Automation,
      run: AutomationRun,
      reveal = false,
      prompt = run.prompt ?? automation.prompt,
      sourceWorkItem?: LinkedWorkItem,
    ) => {
      let reservationId: string | undefined;
      let releaseAfterSettle = false;
      const releaseReservation = () => {
        if (!reservationId) return;
        automationSessionReservations.current.delete(reservationId);
        reservationId = undefined;
      };
      try {
        const eventRun = run.trigger === "event";
        const linkedWorkItem =
          sourceWorkItem ?? linkedWorkItemFromAutomationEvent(run);
        let session =
          automation.reuseSession && automation.lastSessionId
            ? sessionsRef.current.find(
                (entry) =>
                  entry.id === automation.lastSessionId &&
                  entry.harness === automation.harness &&
                  !entry.busy &&
                  !entry.worktreeRemoved &&
                  !automationSessionReservations.current.has(entry.id) &&
                  (automation.workspaceMode === "current"
                    ? entry.workspaceMode !== "worktree" &&
                      !entry.worktreeCwd &&
                      pathKey(entry.cwd) === pathKey(automation.cwd)
                    : automation.workspaceMode === "existing"
                      ? pathKey(sessionWorkCwd(entry)) ===
                        pathKey(automation.worktreeCwd ?? "")
                      : false),
              )
            : undefined;

        if (!session) {
          session = {
            ...newSession(
              automation.harness,
              automation.cwd,
              automation.model,
              automation.runtimeMode,
              automation.modelSettings,
            ),
            title: eventRun
              ? HARNESS_LABEL[automation.harness]
              : formatSessionTitle(automation.harness, automation.name),
            automationId: automation.id,
            ...(linkedWorkItem ? { linkedWorkItem } : {}),
            ...(automation.workspaceMode === "worktree"
              ? { workspaceMode: "worktree" as const, worktreeBase: "HEAD" }
              : automation.workspaceMode === "existing" &&
                  automation.worktreeCwd
                ? { worktreeCwd: automation.worktreeCwd }
                : {}),
          };
          const nextSessions = [...sessionsRef.current, session];
          sessionsRef.current = nextSessions;
          setSessions(nextSessions);
          const tab = newTab(session.id);
          appendTab(tab, automation.cwd);
          if (reveal) {
            setActiveTabId(tab.id);
            setComposerFocused(false);
          }
        } else {
          const stamped = {
            ...session,
            automationId: automation.id,
            model: automation.model,
            modelSettings: automation.modelSettings ?? {},
            runtimeMode: automation.runtimeMode,
            ...(linkedWorkItem ? { linkedWorkItem } : {}),
          };
          session = stamped;
          const nextSessions = sessionsRef.current.map((entry) =>
            entry.id === stamped.id ? stamped : entry,
          );
          sessionsRef.current = nextSessions;
          setSessions(nextSessions);
          if (reveal) {
            focusOpenSession(session.id);
          }
        }

        reservationId = session.id;
        automationSessionReservations.current.add(session.id);

        if (automation.sessionFolderId && looksLikeProject(automation.cwd)) {
          saveSessionFolders(
            automation.cwd,
            placeSessionInFolder(
              loadSessionFolders(automation.cwd),
              session.id,
              { kind: "existing", folderId: automation.sessionFolderId },
            ),
          );
        }

        if (reveal) {
          setSearchViewOpen(false);
          setInboxViewOpen(false);
          setNotesViewOpen(false);
          setAutomationsViewOpen(false);
          setSidebarTab("sessions", session.cwd);
        }

        await updateAutomationRun(run.id, "running", {
          sessionId: session.id,
        });
        // From here the settlement callback owns reservation cleanup, including
        // a rejected submission that never starts an agent turn.
        releaseAfterSettle = true;
        await submitWithSettlement({
          submit: (onSettled) =>
            submitSession(session.id, prompt, [], {
              refreshTitle: eventRun,
              onSettled,
            }),
          rejectionMessage: t("app.gate.agent.run_not_started"),
          onSettled: (outcome) => {
            const status =
              outcome.status === "completed"
                ? "succeeded"
                : outcome.status === "cancelled"
                  ? "cancelled"
                  : "failed";
            void updateAutomationRun(run.id, status, {
              sessionId: session.id,
              ...(outcome.error ? { error: outcome.error } : {}),
            })
              .catch(() => undefined)
              .finally(releaseReservation);
          },
        });
      } catch (reason: unknown) {
        await updateAutomationRun(run.id, "failed", {
          error: reason instanceof Error ? reason.message : String(reason),
        }).catch(() => undefined);
        throw reason;
      } finally {
        if (!releaseAfterSettle) releaseReservation();
      }
    },
    [appendTab, focusOpenSession, submitSession],
  );

  const queueMonoSessionCompletion = useCallback(
    async (
      monoId: string,
      message: QueuedMessage,
      current: () => QueuedMessage | undefined = () => message,
    ) => {
      if (!isMonoSession(monoId) || removingSessionIds.current.has(monoId))
        return;
      if (
        !(await ensureOpenSession(monoId)) ||
        removingSessionIds.current.has(monoId)
      )
        return;
      setSessions((previous) => {
        const latest = current();
        return latest
          ? previous.map((session) =>
              session.id === monoId
                ? enqueueMonoSessionCompletion(session, latest)
                : session,
            )
          : previous;
      });
    },
    [ensureOpenSession],
  );
  const queueMonoSessionCompletionRef = useRef(queueMonoSessionCompletion);
  queueMonoSessionCompletionRef.current = queueMonoSessionCompletion;
  const monoCompletionBatches = useRef<MonoSessionCompletionBatches | null>(
    null,
  );
  if (!monoCompletionBatches.current) {
    monoCompletionBatches.current = new MonoSessionCompletionBatches(
      (monoId, message, current) =>
        queueMonoSessionCompletionRef.current(monoId, message, current),
    );
  }
  useEffect(() => {
    monoCompletionBatches.current!.closeInactive(({ monoId, turn }) => {
      const mono = sessionsRef.current.find((session) => session.id === monoId);
      return !!mono?.busy && turnGen.current.get(monoId) === turn;
    });
  }, [sessions]);

  const { launchSession } = useSessionLaunch({
    session: { ref: sessionsRef, setSessions },
    tabs: { ref: tabsRef, setTabs, append: appendTab },
    project: { setCwd: setProjectCwd, setRecents },
    view: {
      setActiveTabId,
      setComposerFocused,
      setSidebarTab,
      closeSearch: () => setSearchViewOpen(false),
      closeInbox: () => setInboxViewOpen(false),
      closeNotes: () => setNotesViewOpen(false),
      closeAutomations: () => setAutomationsViewOpen(false),
    },
    submit: { submit: submitSession, saveDraft: onSaveDraft },
  });

  const ensureAutomationRecovery = useCallback(() => {
    // Recovery cancels runs it thinks are dead and relaunches pending ones
    // without a cross-window claim. Only the boot window may do that.
    if (!isPrimaryWindow()) return Promise.resolve();
    if (!automationRecoveryRef.current) {
      const recovery = (async () => {
        const pending = await recoverAutomationRuns(
          automationRecoveryCutoffRef.current,
        );
        for (const item of pending) {
          await launchAutomation(
            item.automation,
            item.run,
            false,
            item.run.prompt ?? item.automation.prompt,
          ).catch(() => undefined);
        }
      })();
      automationRecoveryRef.current = recovery.catch((error: unknown) => {
        automationRecoveryRef.current = null;
        throw error;
      });
    }
    return automationRecoveryRef.current;
  }, [launchAutomation]);

  useEffect(() => {
    let disposed = false;
    let evaluating = false;
    const evaluate = async () => {
      if (disposed || evaluating) return;
      evaluating = true;
      try {
        await ensureAutomationRecovery();
        const due = await claimDueAutomations();
        for (const item of due) {
          if (disposed) break;
          void launchAutomation(item.automation, item.run).catch(
            () => undefined,
          );
        }
      } catch {
        // Scheduling retries on the next tick; individual claimed runs record
        // launch failures in launchAutomation.
      } finally {
        evaluating = false;
      }
    };
    void evaluate();
    const timer = window.setInterval(() => void evaluate(), 30_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") void evaluate();
    };
    // A suspend leaves the schedule overdue and can leave a stream silent.
    const unlistenResumed = listen(SYSTEM_RESUMED_EVENT, () => {
      void resumeOpenCodeStreams();
      void evaluate();
    });
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      disposed = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      void unlistenResumed.then((off) => off()).catch(() => undefined);
    };
  }, [ensureAutomationRecovery, launchAutomation]);

  // The sleep inhibitor follows the turns actually running. Sending the whole
  // set means a finished or crashed turn cannot keep the machine awake.
  useSleepInhibitor(sessions);
  useDiscordPresence({
    sessions,
    projectCwd,
    active: isPrimaryWindow(),
  });

  const onInboxAppeared = useCallback(
    (items: Parameters<typeof claimInboxAutomationRuns>[0]) => {
      void ensureAutomationRecovery()
        .then(() => claimInboxAutomationRuns(items))
        .then((due) => {
          for (const item of due) {
            void launchAutomation(
              item.automation,
              item.run,
              false,
              item.prompt,
              item.linkedWorkItem,
            ).catch(() => undefined);
          }
        })
        .catch(() => undefined);
    },
    [ensureAutomationRecovery, launchAutomation],
  );

  const onUpdatePlan = useCallback(
    (sessionId: string, blockId: string, text: string) => {
      setSessions((prev) =>
        prev.map((session) => {
          if (remoteProjectFor(session.cwd)) return session;
          if (session.id !== sessionId || session.busy) return session;
          return {
            ...session,
            blocks: session.blocks.map((block) => {
              if (
                block.id !== blockId ||
                block.role !== "plan" ||
                block.plan?.status === "streaming" ||
                block.plan?.status === "building" ||
                block.plan?.status === "built"
              ) {
                return block;
              }
              const originalText = block.plan?.originalText ?? block.text;
              return {
                ...block,
                text,
                plan: {
                  ...(block.plan ?? { status: "ready" as const }),
                  status: "ready" as const,
                  originalText,
                  edited: text !== originalText,
                },
              };
            }),
          };
        }),
      );
    },
    [],
  );

  const onBuildPlan = useCallback(
    (sessionId: string, blockId: string, target?: PlanBuildTarget) => {
      const session = sessionsRef.current.find(
        (entry) => entry.id === sessionId,
      );
      if (session && remoteProjectFor(session.cwd)) {
        buildRemotePlan(sessionId, blockId, target);
        return;
      }
      const block = session?.blocks.find((entry) => entry.id === blockId);
      if (
        !session ||
        session.busy ||
        block?.role !== "plan" ||
        !!block.orchestration ||
        // A revision replaced this plan: the card is muted, and the pane's
        // Build button must not resurrect it either.
        latestPlanBlockId(session.blocks) !== blockId ||
        !block.text.trim() ||
        block.plan?.status === "streaming" ||
        block.plan?.status === "building" ||
        block.plan?.status === "built"
      ) {
        return;
      }
      if (target && session.modelSettings) {
        saveLastModelSettings(session.modelSettings, "fill");
      }
      onSubmit(sessionId, t("session.auto_message.build_plan"), [], {
        intent: "build",
        planBlockId: blockId,
        buildTarget: target,
      });
    },
    [onSubmit],
  );

  const {
    onDeleteQueuedMessage,
    onQueuedMessageEditingChange,
    onEditQueuedMessage,
    onSteerQueuedMessage,
    onResumeQueue,
  } = useSessionQueue({
    state: { sessions, sessionsRef, setSessions },
    flows: {
      submitSession,
      submit: onSubmit,
      enqueueHarnessEvent,
      flushHarnessEvents,
    },
  });

  const { onUsageLimitDismiss, onUsageLimitResumeAtReset, onUsageLimitResume } =
    useUsageLimitRecovery({
      sessions,
      sessionsRef,
      setSessions,
      onSubmit,
    });

  const openSessionBeside = useCallback(
    (
      sourceId: string,
      session: Session,
      cwd: string,
      focusComposer = false,
    ) => {
      const nextSessions = [...sessionsRef.current, session];
      sessionsRef.current = nextSessions;
      setSessions(nextSessions);

      const tab = tabsRef.current.find((entry) =>
        leafIds(entry.layout).includes(sourceId),
      );
      if (tab) {
        const nextTabs = tabsRef.current.map((entry) =>
          entry.id === tab.id
            ? {
                ...entry,
                layout: splitPane(entry.layout, sourceId, "right", session.id),
                focusedId: session.id,
                diffFocused: false,
              }
            : entry,
        );
        tabsRef.current = nextTabs;
        setTabs(nextTabs);
        if (tab.id !== activeTabIdRef.current) setActiveTabId(tab.id);
      } else {
        const nextTab = newTab(session.id);
        appendTab(nextTab, cwd);
        setActiveTabId(nextTab.id);
      }

      setProjectTerminalFocused(false);
      setComposerFocused(focusComposer);
    },
    [appendTab],
  );

  const onSecondOpinion = useCallback(
    (sourceId: string, target: ModelTarget, turn: Block[]) => {
      const source = sessionsRef.current.find(
        (session) => session.id === sourceId,
      );
      if (!source || source.worktreeRemoved) return;
      const { harness, model, modelSettings } = target;
      const cwd = sessionWorkCwd(source);
      const from = harnessForTurn(source.blocks, turn, source.harness);
      const request = buildSecondOpinionRequest({
        from,
        to: harness,
        turn,
        cwd,
      });
      const session = {
        ...newSession(harness, source.cwd, model, source.runtimeMode),
        worktreeCwd: source.worktreeCwd,
        branch: source.branch,
        modelSettings: mergeModelSettings(
          resolveModel(harness, model),
          modelSettings,
        ),
        title: formatSessionTitle(harness, SECOND_OPINION_TITLE),
      };
      openSessionBeside(sourceId, session, source.cwd);
      onSubmit(session.id, request.prompt, [], request.options);
    },
    [onSubmit, openSessionBeside],
  );
  const { updateBtwThread, removeBtwThread, runBtwRequest } = useBtwThreadCore({
    sessionsRef,
    setSessions,
    persistSession,
    btwRequestsRef,
  });

  const onBtwSubmit = useCallback(
    (
      sessionId: string,
      turn: Block[],
      threadId: string,
      messageId: string,
      text: string,
      model?: string,
      modelSettings?: Record<string, string>,
    ) => {
      const source = sessionsRef.current.find(
        (session) => session.id === sessionId,
      );
      const sourceUserId = turn.find((block) => block.role === "user")?.id;
      const sourceEndBlockId = turn[turn.length - 1]?.id;
      const turnHarness = source
        ? harnessForTurn(source.blocks, turn, source.harness)
        : undefined;
      const turnModel = turn.find((block) => block.role === "user")?.turnModel
        ?.id;
      const sourceBlockEarly = source?.blocks.find(
        (block) => block.id === sourceUserId && block.role === "user",
      );
      const existingEarly = sourceBlockEarly?.btwThreads?.find(
        (thread) => thread.id === threadId,
      );
      const requestHarness = source
        ? supportsBtwHarness(turnHarness)
          ? turnHarness
          : (existingEarly?.harness ??
            btwTurnHarness(source.blocks, turn, source.harness))
        : undefined;
      if (
        !source ||
        !supportsBtwHarness(requestHarness) ||
        source.worktreeRemoved ||
        !sourceUserId ||
        !sourceEndBlockId
      ) {
        return false;
      }
      const sourceBlock = sourceBlockEarly;
      if (!sourceBlock) return false;
      const existing = existingEarly;
      const selectedModel =
        model?.trim() ||
        existing?.model ||
        turnModel ||
        nativeModelId(source.model).trim();
      const selectedModelSettings =
        modelSettings ??
        existing?.modelSettings ??
        preferredModelSettings(
          resolveModel(requestHarness, selectedModel || source.model),
          source.modelSettings,
        );
      if (existing?.status === "running") return false;
      if (existing && existing.sourceEndBlockId !== sourceEndBlockId) {
        return false;
      }
      const now = Date.now();
      const thread: BtwThread = existing
        ? {
            ...existing,
            harness: existing.harness ?? turnHarness,
            model: selectedModel || undefined,
            modelSettings: selectedModelSettings,
            status: "running",
            updatedAt: now,
            error: undefined,
            pendingBlocks: [],
            messages: [
              ...existing.messages,
              { id: messageId, role: "user", text, createdAt: now },
            ],
          }
        : {
            id: threadId,
            sourceEndBlockId,
            createdAt: now,
            updatedAt: now,
            status: "running",
            pendingBlocks: [],
            harness: requestHarness,
            ...(selectedModel ? { model: selectedModel } : {}),
            modelSettings: selectedModelSettings,
            messages: [{ id: messageId, role: "user", text, createdAt: now }],
          };
      const updated = updateBtwThread(
        sessionId,
        sourceUserId,
        threadId,
        () => thread,
      );
      if (!updated) return false;
      runBtwRequest({
        sessionId,
        userBlockId: sourceUserId,
        source,
        thread,
        harness: thread.harness ?? requestHarness,
      });
      return true;
    },
    [runBtwRequest, updateBtwThread],
  );

  const onBtwModelChange = useCallback(
    (
      sessionId: string,
      turn: Block[],
      threadId: string,
      model: string,
      modelSettings: Record<string, string>,
    ) => {
      const source = sessionsRef.current.find(
        (session) => session.id === sessionId,
      );
      const sourceUserId = turn.find((block) => block.role === "user")?.id;
      const turnHarness = source
        ? harnessForTurn(source.blocks, turn, source.harness)
        : undefined;
      const nextModel = model.trim();
      const sourceBlock = source?.blocks.find(
        (block) => block.id === sourceUserId && block.role === "user",
      );
      const threadHarness = source
        ? (sourceBlock?.btwThreads?.find((thread) => thread.id === threadId)
            ?.harness ??
          btwTurnHarness(source.blocks, turn, source.harness) ??
          turnHarness)
        : undefined;
      if (
        !source ||
        !supportsBtwHarness(threadHarness) ||
        source.worktreeRemoved ||
        !sourceUserId ||
        !nextModel
      ) {
        return;
      }
      updateBtwThread(sessionId, sourceUserId, threadId, (thread) =>
        thread
          ? {
              ...thread,
              model: nextModel,
              modelSettings,
              updatedAt: Date.now(),
            }
          : undefined,
      );
    },
    [updateBtwThread],
  );

  const { onBtwDelete, onBtwStop, onBtwRetry } = useBtwThreadControls({
    sessionsRef,
    btwRequestsRef,
    removeBtwThread,
    updateBtwThread,
    runBtwRequest,
  });

  const onHandoff = useCallback(
    (sourceId: string, target: ModelTarget, turn: Block[]) => {
      const source = sessionsRef.current.find(
        (session) => session.id === sourceId,
      );
      if (!source || source.worktreeRemoved) return;
      const { harness, model, modelSettings } = target;
      const cwd = sessionWorkCwd(source);
      const from = harnessForTurn(source.blocks, turn, source.harness);
      const sliced = sessionThroughTurn(source, turn);
      const userRequest = turnUserRequest(turn);
      const files = turnEditedFiles(sliced.blocks, cwd);
      const display = sessionDisplayTitle(source.title, source.harness, t);
      const session = {
        ...newSession(harness, source.cwd, model, source.runtimeMode),
        worktreeCwd: source.worktreeCwd,
        branch: source.branch,
        modelSettings: mergeModelSettings(
          resolveModel(harness, model),
          modelSettings,
        ),
        title: formatSessionTitle(
          harness,
          display === "New session" ? HANDOFF_TITLE : display,
        ),
        handoffCard: buildHandoffComposerCard({
          from,
          to: harness,
          brief: buildDeterministicHandoff(sliced),
          userRequest,
          files,
        }),
      };
      openSessionBeside(sourceId, session, source.cwd, true);
    },
    [openSessionBeside],
  );

  const autoContinueKey = sessions
    .filter(
      (session) => canAutoContinue(session) && isLiveHarness(session.harness),
    )
    .map((session) => session.id)
    .join("\n");

  useEffect(() => {
    if (!autoContinueKey) return;
    const ids = autoContinueKey.split("\n");
    // Delay past React StrictMode's dev remount so Continue is not claimed
    // against a discarded tree (sessionStorage also survives Vite reloads).
    const timer = window.setTimeout(() => {
      for (const id of ids) {
        const session = sessionsRef.current.find((entry) => entry.id === id);
        if (
          !session ||
          !canAutoContinue(session) ||
          !isLiveHarness(session.harness)
        ) {
          continue;
        }
        onSubmit(id, continuePrompt());
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [autoContinueKey, onSubmit]);

  const onCompactContext = useCallback(
    (sessionId: string) => {
      const current = sessionsRef.current.find(
        (session) => session.id === sessionId,
      );
      if (current && remoteProjectFor(current.cwd))
        return remoteSessionActions(sessionId)?.compact() ?? false;
      if (!current || current.busy || current.worktreeRemoved) return false;
      if (!canCompactHarnessContext(current.harness)) {
        const unsupported = sessionsRef.current.map((session) =>
          session.id === sessionId
            ? applyHarnessEvent(session, {
                type: "status",
                text: t("app.session.compact_unsupported", {
                  harness: HARNESS_TITLE[current.harness],
                }),
              })
            : session,
        );
        sessionsRef.current = unsupported;
        setSessions(unsupported);
        return true;
      }

      const gen = (turnGen.current.get(sessionId) ?? 0) + 1;
      turnGen.current.set(sessionId, gen);
      const workCwd = sessionWorkCwd(current);
      const started = sessionsRef.current.map((session) =>
        session.id === sessionId
          ? applyHarnessEvent(
              { ...session, busy: true, compacting: true },
              { type: "status", text: trNow("app.compaction_started") },
            )
          : session,
      );
      sessionsRef.current = started;
      setSessions(started);

      void (async () => {
        try {
          await compactHarnessContext({
            harness: current.harness,
            sessionId,
            cwd: workCwd,
            model: current.model,
            modelSettings: current.modelSettings,
            runtimeMode: current.runtimeMode,
            ephemeral: current.ephemeral === true,
            controlsAgents:
              isMonoSession(sessionId) ||
              operatorEnabledInThread(current.blocks) ||
              orchestrator.run(sessionId)?.status === "active",
            onEvent: (event) => {
              if (turnGen.current.get(sessionId) !== gen) return;
              enqueueHarnessEvent(sessionId, event);
            },
          });
          if (turnGen.current.get(sessionId) !== gen) return;
          enqueueHarnessEvent(sessionId, {
            type: "status",
            text: trNow("app.compaction_finished"),
          });
        } catch (error: unknown) {
          if (turnGen.current.get(sessionId) !== gen) return;
          enqueueHarnessEvent(sessionId, {
            type: "session.error",
            message:
              error instanceof Error
                ? error.message
                : t("app.session.compact_failed", {
                    harness: current.harness,
                  }),
          });
        } finally {
          if (turnGen.current.get(sessionId) === gen) {
            flushHarnessEvents();
            const finished = sessionsRef.current.map((session) =>
              session.id === sessionId
                ? { ...session, busy: false, compacting: false }
                : session,
            );
            sessionsRef.current = finished;
            setSessions(finished);
          }
        }
      })();
      return true;
    },
    [enqueueHarnessEvent, flushHarnessEvents],
  );

  const onGoalCommand = useCallback(
    (sessionId: string, action: GoalAction) => {
      const current = sessionsRef.current.find(
        (session) => session.id === sessionId,
      );
      if (!current || current.worktreeRemoved) return;
      if (remoteProjectFor(current.cwd)) return;
      void (async () => {
        try {
          await runHarnessCommand({
            harness: current.harness,
            sessionId,
            cwd: sessionWorkCwd(current),
            model: current.model,
            modelSettings: current.modelSettings,
            runtimeMode: current.runtimeMode,
            command: { name: "goal", text: action },
            onEvent: (event) => enqueueHarnessEvent(sessionId, event),
          });
        } catch (error: unknown) {
          enqueueHarnessEvent(sessionId, {
            type: "session.error",
            message: error instanceof Error ? error.message : String(error),
          });
        }
      })();
    },
    [enqueueHarnessEvent],
  );

  const onStop = useStopTurn({
    sessionsRef,
    turnGen,
    stopSettlingRef,
    tabsRef,
    monoViewIdRef,
    activeTabIdRef,
    projectTerminalFocusedRef,
    flushHarnessEvents,
    setSessions,
  });

  const {
    onApproval,
    onQuestionReply,
    onQuestionInteraction,
    onOpenApprovalSession,
  } = useApprovalHandlers({
    sessionsRef,
    decideMonoBlockRef,
    focusOpenSession,
    onSelectHistorySession,
    setInspectedWorkerId,
  });

  useEffect(() => {
    setSessions((prev) => attachOrchestrationWorkers(prev, orchestrationRuns));
  }, [orchestrationRuns]);

  useEffect(() => {
    const next = consolidateOrchestrationTabs(
      tabs,
      activeTabId,
      orchestrationRuns,
    );
    if (next.tabs !== tabs) setTabs(next.tabs);
    if (next.activeTabId !== activeTabId) setActiveTabId(next.activeTabId);
  }, [tabs, activeTabId, orchestrationRuns]);

  useLayoutEffect(() => {
    orchestrator.bind({
      session: (id) => sessionsRef.current.find((session) => session.id === id),
      sessions: () => sessionsRef.current,
      choices: () =>
        HARNESSES.filter(isHarnessAvailable).map((harness) => ({
          harness,
          models: modelsFor(harness).map(({ id, name }) => ({ id, name })),
        })),
      createWorker: async (run, task) => {
        const projectCwd = orchestrationProjectCwd(run);
        const leadCheckoutCwd = orchestrationCheckoutCwd(run);
        const lead = sessionsRef.current.find(
          (session) => session.id === run.leadId,
        );
        if (!lead) throw new Error(t("app.gate.lead.unavailable"));
        const workspace =
          task.workspacePolicy === "shared"
            ? workspaceIdentity(projectCwd, leadCheckoutCwd)
            : task.workspace
              ? await listWorktrees(leadCheckoutCwd).then((listed) => {
                  const tree = listed.worktrees.find(
                    (entry) =>
                      pathKey(entry.path) ===
                      pathKey(task.workspace!.checkoutCwd),
                  );
                  if (!tree)
                    throw new Error(t("app.gate.worker.worktree_missing"));
                  return workspaceIdentity(
                    projectCwd,
                    tree.path,
                    tree.branch ?? task.workspace!.branch,
                  );
                })
              : await createOrchestrationWorktree(
                  leadCheckoutCwd,
                  orchestrationWorktreeBranchName(task.id),
                ).then((tree) =>
                  workspaceIdentity(
                    projectCwd,
                    tree.path,
                    tree.branch ?? undefined,
                  ),
                );
        const checkoutCwd = workspace.checkoutCwd;
        const scratchDir = await invoke<string>("control_attach_worker", {
          leadId: run.leadId,
          sessionId: task.sessionId,
        });
        const existing = sessionsRef.current.find(
          (session) => session.id === task.sessionId,
        );
        if (existing) {
          if (
            existing.harness !== task.harness ||
            existing.model !== task.model ||
            !sameProjectPath(existing.cwd, projectCwd) ||
            (!existing.worktreeRemoved &&
              !sameProjectPath(sessionWorkCwd(existing), checkoutCwd))
          )
            throw new Error(t("app.gate.worker.config_changed"));
          // The lead's runtime mode governs its agents, including across a
          // change mid-run.
          const synced = {
            ...existing,
            cwd: projectCwd,
            worktreeCwd: sameProjectPath(projectCwd, checkoutCwd)
              ? undefined
              : checkoutCwd,
            branch: workspace.branch,
            worktreeRemoved: false,
            runtimeMode: lead.runtimeMode,
            orchestrationLeadId: run.leadId,
          };
          await upsertSession(synced);
          const next = sessionsRef.current.map((session) =>
            session.id === synced.id ? synced : session,
          );
          sessionsRef.current = next;
          setSessions(next);
          return { scratchDir, workspace };
        }
        const restored = await getSession(task.sessionId);
        if (
          restored &&
          (restored.harness !== task.harness || restored.model !== task.model)
        )
          throw new Error(t("app.gate.worker.model_mismatch"));
        const fresh = {
          ...newSession(task.harness, projectCwd, task.model, lead.runtimeMode),
          ...(sameProjectPath(projectCwd, checkoutCwd)
            ? {}
            : { worktreeCwd: checkoutCwd, branch: workspace.branch }),
          ...(task.modelSettings
            ? {
                modelSettings: mergeModelSettings(
                  resolveModel(task.harness, task.model),
                  task.modelSettings,
                ),
              }
            : {}),
        };
        const base = restored
          ? {
              ...restored,
              busy: false,
              cwd: projectCwd,
              worktreeCwd: sameProjectPath(projectCwd, checkoutCwd)
                ? undefined
                : checkoutCwd,
              branch: sameProjectPath(projectCwd, checkoutCwd)
                ? undefined
                : workspace.branch,
              worktreeRemoved: false,
              runtimeMode: lead.runtimeMode,
            }
          : {
              ...fresh,
              id: task.sessionId,
              title: task.title,
            };
        const worker = { ...base, orchestrationLeadId: run.leadId };
        if (worker.providerSessionId)
          bindHarnessSession(
            worker.harness,
            worker.id,
            worker.providerSessionId,
            sessionWorkCwd(worker),
            worker.providerAccountId,
            worker.blocks,
          );
        await upsertSession(worker);
        const next = [...sessionsRef.current, worker];
        sessionsRef.current = next;
        setSessions(next);
        // Workers belong to the lead's agent panel; no workspace tab is created.
        return { scratchDir, workspace };
      },
      integrateWorker: async (run, task) => {
        const fromCwd = task.workspace?.checkoutCwd;
        if (!fromCwd)
          throw new Error(t("app.gate.worker.checkout_unavailable"));
        const session = sessionsRef.current.find(
          (entry) => entry.id === task.sessionId,
        );
        if (session)
          await Promise.all(
            sessionChildHarnesses(session).map((harness) =>
              stopHarnessSession(harness, task.sessionId),
            ),
          );
        await invokeCommand("harness_kill", { sessionId: task.sessionId });
        await invokeCommand("control_turn_finished", {
          sessionId: task.sessionId,
        });
        await flushSessionCheckpoint(task.sessionId);
        const listed = await listWorktrees(orchestrationCheckoutCwd(run));
        const workerTree = listed.worktrees.find((tree) =>
          sameProjectPath(tree.path, fromCwd),
        );
        const leadTree = listed.worktrees.find((tree) =>
          sameProjectPath(tree.path, orchestrationCheckoutCwd(run)),
        );
        if (!workerTree || !leadTree)
          throw new Error(t("app.gate.worker.checkout_gone"));
        if (workerTree.head !== leadTree.head)
          throw new Error(t("app.gate.worker.branch_moved_running"));
        return applySessionCheckpoint(
          task.sessionId,
          fromCwd,
          orchestrationCheckoutCwd(run),
        );
      },
      cleanupWorker: async (run, task, onlyIfUnchanged) => {
        const workspace = task.workspace;
        if (!workspace || workspace.kind !== "worktree") return true;
        const path = workspace.checkoutCwd;
        await flushSessionCheckpoint(task.sessionId);
        const listed = await listWorktrees(orchestrationCheckoutCwd(run));
        const exists = listed.worktrees.some(
          (tree) => pathKey(tree.path) === pathKey(path),
        );
        if (!exists && onlyIfUnchanged) return false;
        const workerTree = listed.worktrees.find(
          (tree) => pathKey(tree.path) === pathKey(path),
        );
        const leadTree = listed.worktrees.find((tree) =>
          sameProjectPath(tree.path, orchestrationCheckoutCwd(run)),
        );
        if (
          exists &&
          (!workerTree || !leadTree || workerTree.head !== leadTree.head)
        ) {
          if (onlyIfUnchanged) return false;
          throw new Error(t("app.gate.worker.branch_moved"));
        }
        if (onlyIfUnchanged) {
          const safe = await sessionCheckpointCleanupSafe(task.sessionId, path);
          if (!safe) return false;
        } else if (exists) {
          // Re-verify immediately before destructive cleanup. The operation is
          // idempotent, so this also finishes a partially applied integration.
          await applySessionCheckpoint(
            task.sessionId,
            path,
            orchestrationCheckoutCwd(run),
          );
        }

        if (exists) {
          onStop(task.sessionId, true);
          const session = sessionsRef.current.find(
            (entry) => entry.id === task.sessionId,
          );
          if (session) {
            await Promise.all(
              sessionChildHarnesses(session).map((harness) =>
                stopHarnessSession(harness, task.sessionId),
              ),
            );
          }
          await invokeCommand("harness_kill", { sessionId: task.sessionId });
          await invokeCommand("control_turn_finished", {
            sessionId: task.sessionId,
          });
          await flushSessionWrites();
          checkOpenWorktreeFiles(path);
          const removed = await removeOrchestrationWorktree(
            orchestrationCheckoutCwd(run),
            path,
          );
          const affected = new Set([task.sessionId, ...removed.sessionIds]);
          sessionsRef.current = sessionsRef.current.map((session) =>
            affected.has(session.id)
              ? detachSessionWorktree(session, removed.projectCwd, path)
              : session,
          );
          setSessions(sessionsRef.current);
          const detachSummary = (entry: SessionSummary) =>
            affected.has(entry.id)
              ? detachSessionWorktree(entry, removed.projectCwd, path)
              : entry;
          setHistory((current) => current.map(detachSummary));
          setStoredLinkedSessions((current) => current.map(detachSummary));
          if (session)
            await Promise.allSettled(
              sessionChildHarnesses(session).map((harness) =>
                forgetHarnessSession(harness, task.sessionId),
              ),
            );
        } else {
          const detached = sessionsRef.current.find(
            (entry) => entry.id === task.sessionId,
          );
          if (detached && !detached.worktreeRemoved) {
            const next = detachSessionWorktree(
              detached,
              orchestrationProjectCwd(run),
              path,
            );
            sessionsRef.current = sessionsRef.current.map((entry) =>
              entry.id === task.sessionId ? next : entry,
            );
            setSessions(sessionsRef.current);
            if (shouldPersistSession(next)) await upsertSession(next);
          }
        }
        if (workspace.branch)
          await removeOrchestrationBranch(
            orchestrationCheckoutCwd(run),
            workspace.branch,
          );
        await forgetSessionCheckpoint(task.sessionId);
        notifyReviewChanged(task.sessionId);
        return true;
      },
      submit: (id, text, done) => {
        void submitWithSettlement({
          submit: (onSettled) => {
            let acceptance: SubmissionAcceptance = false;
            // Commit an immediate turn before another scheduler update. A
            // deferred submission flushes its own turn after synchronization.
            flushSync(() => {
              acceptance = submitSession(id, text, [], {
                managed: true,
                onSettled,
              });
            });
            return acceptance;
          },
          onSettled: done,
          rejectionMessage: t("app.gate.agent.cannot_accept"),
        }).catch(logError);
      },
      steer: async (id, text) => {
        flushHarnessEvents();
        const session = sessionsRef.current.find((entry) => entry.id === id);
        if (!session) throw new Error(t("app.gate.agent.unavailable"));
        if (!session.busy) throw new Error(t("app.gate.agent.no_turn"));
        if (
          !isLiveHarness(session.harness) ||
          !canSteerHarness(session.harness)
        )
          throw new Error(
            `${session.harness} cannot take guidance mid-turn. Wait for the turn to finish, then use message.`,
          );
        // Record it on the worker before dispatch, so its own transcript shows
        // why it changed course even if the harness call then fails.
        const next = sessionsRef.current.map((entry) =>
          entry.id === id ? appendSteerUser(entry, text) : entry,
        );
        sessionsRef.current = next;
        setSessions(next);
        await steerHarnessTurn({
          harness: session.harness,
          sessionId: id,
          cwd: sessionWorkCwd(session),
          model: session.model,
          modelSettings: session.modelSettings,
          text,
        });
      },
      respondApproval: (id, requestId, decision) => {
        const session = sessionsRef.current.find((entry) => entry.id === id);
        if (session)
          respondHarnessApproval(session.harness, id, requestId, decision);
      },
      answerQuestion: (id, requestId, reply) => {
        const session = sessionsRef.current.find((entry) => entry.id === id);
        if (session)
          respondHarnessQuestion(session.harness, id, requestId, reply);
      },
      stop: async (id) => {
        const session = sessionsRef.current.find((entry) => entry.id === id);
        onStop(id, true);
        try {
          if (session)
            await Promise.all(
              sessionChildHarnesses(session).map((harness) =>
                stopHarnessSession(harness, id),
              ),
            );
        } finally {
          // Also reap processes left behind by a renderer reload, before the
          // corresponding session has been restored in this window.
          await invoke("harness_kill", { sessionId: id });
          await invoke("control_turn_finished", { sessionId: id });
        }
      },
    });
  }, [checkOpenWorktreeFiles, submitSession, onStop, flushHarnessEvents]);

  useEffect(() => {
    orchestrator.sync();
  }, [sessions]);

  useCliLaunch({
    sessions: {
      ref: sessionsRef,
      set: setSessions,
      ensureOpen: ensureOpenSession,
      submit: submitSession,
      saveDraft: onSaveDraft,
      turnGen,
    },
    launch: { start: launchSession },
    lifecycle: {
      stop: onStop,
      remove: onRemoveHistorySession,
      removing: removingSessionIds,
      switchingWorktrees,
      flushEvents: flushHarnessEvents,
    },
    mono: { completionBatches: monoCompletionBatches },
    worktrees: { list: listWorktrees, create: createWorktree },
    reply: {
      respond: (id, response) => invoke("control_reply", { id, response }),
      onError: logError,
    },
  });

  const confirmingOrchestration = useRef(new Set<string>());
  const queueWorkerPanes = useCallback(
    (workers: OrchestrationWorkerDetail[]) => {
      // Finished workers are not open; load stored transcripts before the
      // tabs appear so the pane does not flash the empty state.
      void prepareOrchestrationWorkerDetails(workers, {
        openLead: async (leadId) => {
          if (!focusOpenSession(leadId)) await onSelectHistorySession(leadId);
        },
        openWorker: ensureOpenSession,
        hasSession: (id) =>
          sessionsRef.current.some((session) => session.id === id),
      })
        .then((request) => {
          if (request?.workers.length) setWorkerDetailRequest(request);
        })
        .catch(logError);
    },
    [ensureOpenSession, focusOpenSession, onSelectHistorySession],
  );
  const onOpenWorkerDetails = useCallback(
    (worker: OrchestrationWorkerDetail) => {
      setInspectedWorkerId(worker.sessionId);
      queueWorkerPanes([worker]);
    },
    [queueWorkerPanes],
  );
  useEffect(() => {
    if (!workerDetailRequest) return;
    const { leadId, workers } = workerDetailRequest;
    const tab = tabs.find((entry) => leafIds(entry.layout).includes(leadId));
    if (!tab) {
      // Still opening: this runs again on the commit that lands the lead. If
      // the lead never arrived at all, drop the request rather than let it
      // fire against some later tab change.
      if (!sessionsRef.current.some((entry) => entry.id === leadId)) {
        setWorkerDetailRequest(null);
      }
      return;
    }
    setWorkerDetailRequest(null);
    // Every agent of a run shares one pane, the way files do: `openEditorTab`
    // focuses an open tab, adds to the pane already beside the lead, or splits
    // one off when there is none.
    const cwd =
      sessionsRef.current.find((entry) => entry.id === leadId)?.cwd ??
      projectCwdRef.current;
    const files = workers.map((worker) =>
      newAgentTab(worker.title, cwd, {
        sessionId: worker.sessionId,
        leadId,
        harness: worker.harness,
      }),
    );
    setTabs((prev) =>
      prev.map((entry) => {
        if (entry.id !== tab.id) return entry;
        const opened = files.reduce(
          (next, file) => openEditorTab(next, file),
          entry,
        );
        // Leave the first worker focused so View agents lands on the start
        // of the run rather than the last tab added.
        return files[0] ? openEditorTab(opened, files[0]) : opened;
      }),
    );
    setActiveTabId(tab.id);
    setComposerFocused(false);
  }, [tabs, workerDetailRequest]);
  const orchestrationWorkers = useMemo(
    () => ({
      selectedId: inspectedWorkerId,
      inspect: setInspectedWorkerId,
      openDetails: onOpenWorkerDetails,
    }),
    [inspectedWorkerId, onOpenWorkerDetails],
  );
  const updateOrchestrationCard = useCallback(
    (leadId: string, blockId: string, proposal: OrchestrationProposal) => {
      const next = sessionsRef.current.map((session) =>
        session.id === leadId
          ? withOrchestrationProposal(session, blockId, proposal)
          : session,
      );
      sessionsRef.current = next;
      setSessions(next);
      return next.find((session) => session.id === leadId);
    },
    [],
  );
  const orchestrationActions = useMemo(
    () => ({
      open: onOpenApprovalSession,
      openAgents: queueWorkerPanes,
      update: (
        leadId: string,
        blockId: string,
        edited: OrchestrationProposal,
      ) => {
        const session = sessionsRef.current.find(
          (entry) => entry.id === leadId,
        );
        const proposal = session?.blocks.find(
          (block) => block.id === blockId,
        )?.orchestration;
        if (
          !session ||
          session.busy ||
          proposal?.status !== "ready" ||
          confirmingOrchestration.current.has(leadId)
        )
          return;
        // Keep the discovered catalog authoritative while allowing task and parallelism edits.
        const settings = validateOrchestrationSettings({
          ...proposal.settings,
          maxWorkers: edited.settings.maxWorkers,
        });
        updateOrchestrationCard(leadId, blockId, {
          ...proposal,
          settings,
          tasks: edited.tasks,
        });
      },
      confirm: async (leadId: string, blockId: string) => {
        if (confirmingOrchestration.current.has(leadId)) return;
        confirmingOrchestration.current.add(leadId);
        let proposal: OrchestrationProposal | undefined;
        try {
          await orchestrator.hydrate(leadId);
          const session = sessionsRef.current.find(
            (entry) => entry.id === leadId,
          );
          proposal = session?.blocks.find(
            (block) => block.id === blockId,
          )?.orchestration;
          if (!session || session.busy || proposal?.status !== "ready")
            throw new Error(t("app.gate.proposal.still_running"));
          if (
            session.harness !== proposal.author.harness ||
            session.model !== proposal.author.model
          )
            throw new Error(t("app.gate.proposal.lead_changed"));
          const starting = updateOrchestrationCard(leadId, blockId, {
            ...proposal,
            status: "starting",
          })!;
          // Save the edited card before anything can execute.
          await upsertSession(starting);
          await orchestrator.startApproved(leadId, blockId, proposal);
          updateOrchestrationCard(leadId, blockId, {
            ...proposal,
            status: "approved",
          });
        } catch (error) {
          if (proposal)
            updateOrchestrationCard(leadId, blockId, {
              ...proposal,
              status: "ready",
            });
          throw error;
        } finally {
          confirmingOrchestration.current.delete(leadId);
        }
      },
      retry: (leadId: string, blockId: string) => {
        const session = sessionsRef.current.find(
          (entry) => entry.id === leadId,
        );
        const proposal = session?.blocks.find(
          (block) => block.id === blockId,
        )?.orchestration;
        if (!session || session.busy || !proposal) return;
        onSubmit(leadId, proposal.request, [], {
          intent: "orchestrate",
          orchestrationRetry: proposal,
        });
      },
    }),
    [
      onOpenApprovalSession,
      queueWorkerPanes,
      onSubmit,
      updateOrchestrationCard,
    ],
  );

  const onSelectLiveAgent = useLiveAgentSelection({
    setSearchViewOpen,
    setInboxViewOpen,
    setNotesViewOpen,
    setAutomationsViewOpen,
    onOpenApprovalSession,
  });

  const { titleTabs } = useTitleTabs({
    deckProjectTabs,
    sessions,
    dirtyFiles,
    unseenFinishedIds,
    insetLayout,
    openAppViews,
    notesEnabled,
    shownMonoTabs,
    sidebarCwd,
    titleTabOrder,
    settingsOpen,
    monoCovers,
    monoViewTabId,
    activeAppView,
    tabProjectsRef,
  });

  // `history` now spans every visited project; consumers that expect the
  // current project only get this slice.
  const projectHistory = useMemo(
    () => history.filter((entry) => sameProjectPath(entry.cwd, sidebarCwd)),
    [history, sidebarCwd],
  );

  const sidebarHistoryRows = useMemo(
    () =>
      historyWithLiveSessions(
        history,
        // A habit's hidden run is never one of the project's chats.
        promptableSessions,
        sidebarCwd,
        {
          ...(projectBranches?.current
            ? { branch: projectBranches.current }
            : {}),
          ...(sidebarCwd && sidebarCwd !== "~"
            ? { repo: projectName(sidebarCwd) }
            : {}),
        },
        orchestrationRuns,
      ),
    [
      history,
      projectBranches,
      promptableSessions,
      sidebarCwd,
      orchestrationRuns,
    ],
  );
  const sidebarHistory = useStableValue(
    sidebarHistoryRows,
    sameSessionSummaries,
  );
  const {
    unseen: inboxUnseen,
    linkedSessionUpdateIds,
    linkedSessionUpdates,
  } = useInboxActivity(recents, sidebarCwd, sidebarHistory, {
    onAppeared: onInboxAppeared,
    scopeProject: appViewScope,
  });
  linkedSessionUpdatesRef.current = linkedSessionUpdates;
  const inboxRelatedSessions = useMemo(() => {
    const byId = new Map<string, SessionSummary>();
    for (const session of storedLinkedSessions) byId.set(session.id, session);
    for (const session of history) {
      if (session.linkedWorkItem) byId.set(session.id, session);
    }
    for (const session of sessions) {
      if (session.inboxAsk || !session.linkedWorkItem) continue;
      const current = byId.get(session.id);
      const summary = summaryFromSession(session);
      byId.set(
        session.id,
        current
          ? {
              ...current,
              harness: summary.harness,
              model: summary.model,
              runtimeMode: summary.runtimeMode,
              title: summary.title,
              cwd: summary.cwd,
              linkedWorkItem: summary.linkedWorkItem,
            }
          : summary,
      );
    }
    return [...byId.values()].sort(
      (a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id),
    );
  }, [history, sessions, storedLinkedSessions]);
  const repairSessions = useMemo(
    () => ciRepairSessions(history, sessions),
    [history, sessions],
  );
  const openProjectSessionRows = useMemo(
    () =>
      sessions
        .filter(
          (session) =>
            !session.inboxAsk &&
            !session.ephemeral &&
            !session.orchestrationLeadId &&
            sameProjectPath(session.cwd, sidebarCwd),
        )
        .map((session) =>
          summaryFromSession(session, {
            ...(projectBranches?.current
              ? { branch: projectBranches.current }
              : {}),
            ...(sidebarCwd && sidebarCwd !== "~"
              ? { repo: projectName(sidebarCwd) }
              : {}),
          }),
        ),
    [projectBranches, sessions, sidebarCwd],
  );
  const openProjectSessions = useStableValue(
    openProjectSessionRows,
    sameSessionSummaries,
  );

  // The inset layout has no project rail, so its sidebar takes the primary
  // toggle.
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

  const sessionPaneProps: WorkspaceSessionPaneProps = {
    workspaceSwitchingSessionId: workspaceNavigation.pending
      ? active?.id
      : undefined,
    recents,
    hideProjectPicker: true,
    onFocus: onFocusPane,
    onClose: onClosePane,
    onCwdChange,
    onBranchChange,
    onWorktreeChange: onComposerWorktreeChange,
    onRemoteSnapshot,
    onWorkspaceModeChange,
    onWorktreeBaseChange,
    onManageWorktrees,
    onModelChange,
    onOpenProviderSettings,
    onModelSettingsChange,
    onRuntimeModeChange,
    onSaveDraft,
    onRemoveDraft,
    onSubmit,
    onStop,
    onCompactContext,
    onGoalCommand,
    onPlaceSessionInFolder,
    onDeleteQueuedMessage,
    onEditQueuedMessage,
    onQueuedMessageEditingChange,
    onSteerQueuedMessage,
    onResumeQueue,
    onUsageLimitResume,
    onUsageLimitResumeAtReset,
    onUsageLimitDismiss,
    onInboxCardDismiss,
    onLinkedWorkItemUpdateCardDismiss,
    onNoteCardDismiss,
    onOpenLinkedWorkItem,
    onArchiveSession: onArchiveHistorySession,
    onDeleteSession: onDeleteHistorySession,
    onApproval,
    onQuestionReply,
    onQuestionInteraction,
    onOpenFile,
    onOpenDiff,
    onOpenPlan,
    onBuildPlan,
    onSecondOpinion,
    onHandoff,
    onBtwSubmit,
    onBtwRetry,
    onBtwDelete,
    onBtwStop,
    onBtwModelChange,
    onNewTerminal: onNewTerminalInSession,
  };
  const paneProps: WorkspacePaneProps = {
    ...sessionPaneProps,
    onSelectFile: onSelectFileSurface,
    onCloseFile,
    onCloseOtherFiles,
    onPinFile,
    onReorderFiles,
    onFileDirtyChange,
    onFileErrorCountChange,
    transcriptPool,
    editorNavigation,
    onUpdatePlan,
    onMovePane,
    onDetachPane,
    onTerminalMetaChange,
  };

  // Renames, mascot picks and new projects show up on the rail.
  const monoViewMono = monoViewId ? monoForSession(monoViewId) : undefined;
  const onOpenMonoViewSettings = monoViewMono
    ? () => setMonoSettingsFor(monoViewMono.id)
    : undefined;
  const selectedMonoActivity = resolveMonoActivity(
    monoActivity,
    monoViewSession,
  );
  // The chat marks the turn whose activity the overview is showing.
  const monoActivityShownTurnId =
    monoOverviewOpen && monoOverviewTab === "activity"
      ? selectedMonoActivity?.turnId
      : undefined;
  const monoViewBlocks = monoViewSession?.blocks;
  const monoViewBusy = !!monoViewSession?.busy;
  const monoViewCwd = monoViewSession ? sessionWorkCwd(monoViewSession) : "";
  const monoEditedPaths = useMemo(
    () =>
      monoViewBlocks && !monoViewBusy
        ? sessionEditPaths(monoViewBlocks)
        : undefined,
    [monoViewBlocks, monoViewBusy],
  );
  // The session's changes, on the overview's tab instead of under a message.
  const monoChangeTotals = useSessionChangeTotals(
    monoViewSession?.id ?? "",
    monoViewCwd,
    {
      enabled: !monoViewSession?.worktreeRemoved,
      busy: monoViewBusy,
      editedPaths: monoEditedPaths,
    },
  );
  const monoLaunches = useMemo(
    () => (monoViewBlocks ? monoSpawnedSessions(monoViewBlocks) : []),
    [monoViewBlocks],
  );
  const monoDocuments = useMemo(
    () => (monoViewBlocks ? artifactCards(monoViewBlocks) : []),
    [monoViewBlocks],
  );
  const monoActivityView =
    monoViewSession && selectedMonoActivity ? (
      <MonoActivityView
        key={selectedMonoActivity.turnId}
        blocks={selectedMonoActivity.blocks}
        live={selectedMonoActivity.live}
        cwd={sessionWorkCwd(monoViewSession)}
        onApproval={
          monoViewSession.worktreeRemoved
            ? undefined
            : (requestId, decision) =>
                onApproval(monoViewSession.id, requestId, decision)
        }
        onOpenFile={onOpenFile}
        onOpenDiff={onOpenDiff}
      />
    ) : null;
  // Status for the cards of the sessions the open Mono launched, rebuilt only
  // when one changes state or title rather than on every streamed token. One
  // that is no longer open cannot be running, so it reads as done.
  // A card names its session as the sidebar does. One that is not open has
  // its saved title fetched, rather than the prompt it was launched with, so
  // opening it does not rename the card.
  const [storedLaunchTitles, setStoredLaunchTitles] = useState<
    ReadonlyMap<string, string>
  >(() => new Map());
  // The two derived keys below walk every launch; indexing the open sessions
  // once turns M full scans of N sessions into one N-pass build plus M lookups.
  const sessionsById = useMemo(
    () =>
      monoLaunches.length
        ? new Map(sessions.map((session) => [session.id, session]))
        : undefined,
    [sessions, monoLaunches.length],
  );
  const unopenedLaunchesKey = JSON.stringify(
    monoLaunches.flatMap((launch) =>
      storedLaunchTitles.has(launch.sessionId) ||
      sessionsById?.has(launch.sessionId)
        ? []
        : [launch.sessionId],
    ),
  );
  useEffect(() => {
    const ids: string[] = JSON.parse(unopenedLaunchesKey);
    if (ids.length === 0) return;
    let current = true;
    void Promise.all(ids.map((id) => getSession(id).catch(() => null))).then(
      (stored) => {
        if (!current) return;
        setStoredLaunchTitles((previous) => {
          const next = new Map(previous);
          stored.forEach((session, index) =>
            next.set(ids[index], session?.title ?? ""),
          );
          return next;
        });
      },
    );
    return () => {
      current = false;
    };
  }, [unopenedLaunchesKey]);
  const monoLaunchesKey = JSON.stringify(
    monoLaunches.map((launch) => {
      const live = sessionsById?.get(launch.sessionId);
      return live
        ? [launch.sessionId, launchedSessionState(live), live.title]
        : [
            launch.sessionId,
            "done",
            storedLaunchTitles.get(launch.sessionId) || launch.title,
          ];
    }),
  );
  const monoLaunchedSessions = useMemo(
    () =>
      new Map<string, LaunchedSessionView>(
        (
          JSON.parse(monoLaunchesKey) as [
            string,
            LaunchedSessionState,
            string,
          ][]
        ).map(([id, state, title]) => [id, { state, title }]),
      ),
    [monoLaunchesKey],
  );
  const monoShownSessionPane = shownMonoSessionId
    ? sessions.find((session) => session.id === shownMonoSessionId)
    : undefined;
  const monoShownSessionActive =
    !!monoShownSessionPane && monoShownSessionFocused;
  const monoShownSessionView = monoShownSessionPane
    ? {
        sessionId: monoShownSessionPane.id,
        title: sessionDisplayTitle(
          monoShownSessionPane.title,
          monoShownSessionPane.harness,
          t,
        ),
        pane: (
          <SessionPane
            {...sessionPaneProps}
            session={monoShownSessionPane}
            // The Mono view covers the workspace, so a review opens
            // beside the chat rather than in a hidden tab.
            onOpenDiff={onOpenMonoDiff}
            // The Mono runs this session; handing it off or asking for a
            // second opinion belongs in its own tab.
            onSecondOpinion={undefined}
            onHandoff={undefined}
            visible={monoCovers}
            focused={monoShownSessionActive && !projectTerminalFocused}
            inSplit={false}
            addToChatTarget={false}
            composerFocused={
              monoShownSessionActive &&
              composerFocused &&
              !projectTerminalFocused
            }
            composerFocusToken={composerFocusToken}
          />
        ),
      }
    : undefined;
  const monoOverviewPanel =
    monoViewMono && monoViewSession ? (
      <MonoOverview
        key={monoViewMono.id}
        open={monoOverviewOpen}
        monoId={monoViewMono.id}
        cwd={monoViewSession.cwd}
        agent={monoLook(monoViewMono)}
        state={monoState(monoViewSession, t)}
        launches={monoLaunches}
        sessions={sessions}
        history={history}
        documents={monoDocuments}
        activity={monoActivityView}
        changes={{
          sessionId: monoViewSession.id,
          cwd: monoViewCwd,
          totals: monoChangeTotals,
          request: monoChangesRequest,
          textHarness: monoViewSession.harness,
          projects: monoViewMono.projects,
        }}
        tab={monoOverviewTab}
        onTabChange={setMonoOverviewTab}
        onOpenSession={(sessionId) =>
          showMonoLaunchedSession(monoViewSession.id, sessionId)
        }
        shownSession={monoShownSessionView}
        // Back lands on every session it started.
        onBackFromSession={() => {
          setMonoShownSession(null);
          setMonoShownSessionFocused(false);
        }}
        onOpenSessionInWorkspace={onOpenMonoLaunchedSession}
        onOpenDocument={(id) => {
          setMonoShownSession(null);
          setMonoOverviewDocument(id);
        }}
        shownDocumentId={monoOverviewDocument ?? undefined}
        onBackFromDocument={() => setMonoOverviewDocument(null)}
        onOpenFile={onOpenFile}
        onClose={() => setMonoOverviewOpen(false)}
        windowControls={monoCovers ? <WindowControls /> : undefined}
      />
    ) : null;
  const monoSettingsDialog = (
    <MonoSettingsOverlay
      open={monoCovers && monoSettingsFor === monoViewMono?.id}
      mono={monoViewMono}
      session={monoViewSession}
      t={t}
      onModelChange={onModelChange}
      onModelSettingsChange={onModelSettingsChange}
      onRuntimeModeChange={onRuntimeModeChange}
      onReset={onResetMono}
      onClose={() => setMonoSettingsFor(null)}
    />
  );
  const monoRailState = useMemo(() => {
    const states = new Map<string, MonoState>();
    const unseen = new Map<string, number>();
    for (const mono of listMonos()) {
      const session = mono.sessionId
        ? sessions.find((entry) => entry.id === mono.sessionId)
        : undefined;
      if (session) states.set(mono.id, monoState(session, t));
      const count = mono.sessionId
        ? monoReplies.counts.get(mono.sessionId)
        : undefined;
      if (count) unseen.set(mono.id, count);
    }
    return { states, unseen };
    // The roster is read through its snapshot.
  }, [monosSnap, sessions, monoReplies.counts]);
  const monoRail = useStableValue(monoRailState);
  const busyProjectPaths = useStableValue(
    promptableSessions.flatMap((session) =>
      session.busy && session.cwd ? [session.cwd] : [],
    ),
  );
  const onOpenRailMono = useCallback(
    (monoId: string) => void onOpenMono(monoId),
    [onOpenMono],
  );
  const onDeleteRailMono = useCallback(
    (monoId: string) => void onDeleteMono(monoId),
    [onDeleteMono],
  );
  // The memoized sidebar only skips a streamed batch if this keeps identity.
  const sidebarMonos = useMemo(
    () =>
      monosEnabled
        ? {
            activeId: monoViewMono?.id,
            states: monoRail.states,
            unseenCounts: monoRail.unseen,
            onOpen: onOpenRailMono,
            onCreate: onCreateMono,
            onDelete: onDeleteRailMono,
          }
        : undefined,
    [
      monosEnabled,
      monoViewMono?.id,
      monoRail,
      onOpenRailMono,
      onCreateMono,
      onDeleteRailMono,
    ],
  );
  const chromeSurfaceOpen =
    searchViewOpen ||
    settingsOpen ||
    inboxViewOpen ||
    notesViewOpen ||
    automationsViewOpen;
  const compactProjectRail = collapsedProjectRailMode === "compact";
  // The inset layout keeps its tabs across the top of the window at all
  // times, with the rail and the card below them.
  const titleBarSpansWindow = insetLayout;
  const titleBarInBody = !insetLayout;
  // Matches when the sidebar portals Explorer or Changes into the panel.
  const insetRightPanelShown =
    insetLayout &&
    (rightPanelOpen || rightPanelClosing) &&
    !settingsOpen &&
    !monoCovers &&
    !activeAppView &&
    looksLikeProject(sidebarCwd);
  // The right panel grows from the card's edge and pushes the workspace. Its
  // own contents keep their full width and ride its edge.
  // A reversal mid-slide starts from wherever the width currently is.
  useLayoutEffect(() => {
    const toggled = rightPanelWasOpen.current !== rightPanelOpen;
    rightPanelWasOpen.current = rightPanelOpen;
    const pane = rightPanelRef.current;
    const content = pane?.firstElementChild;
    if (!toggled || !pane || !(content instanceof HTMLElement)) return;
    const reduceMotion = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const animate =
      insetRightPanelShown &&
      typeof pane.animate === "function" &&
      !reduceMotion;
    const current = pane.getBoundingClientRect().width;
    const from = rightPanelAnimation.current || !rightPanelOpen ? current : 0;
    rightPanelAnimation.current?.cancel();
    rightPanelAnimation.current = null;
    endRightPanelTransition.current?.();
    endRightPanelTransition.current = null;
    releaseRightPanelChat();
    if (!animate) {
      content.style.width = "";
      if (!rightPanelOpen) setRightPanelClosing(false);
      return;
    }
    // The committed width; a running slide only overrides it. Only the
    // width is pinned: the column still stretches the contents to full
    // height, so the panel's scrolling content stays put while it slides.
    const full = parseFloat(pane.style.width) || pane.offsetWidth;
    content.style.width = `${full}px`;
    endRightPanelTransition.current = beginLayoutTransition();
    const duration = rightPanelOpen ? 240 : 200;
    const easing = "cubic-bezier(0.32, 0.72, 0, 1)";
    // The chat resizes across the same slide, so the text settles while the
    // panel is still travelling instead of after it stops.
    const row = pane.parentElement;
    if (row)
      rightPanelChatSlide.current = slideChatWidths(row, {
        opening: rightPanelOpen,
        panelWidth: full,
        duration,
        easing,
      });
    const animation = pane.animate(
      [{ width: `${from}px` }, { width: `${rightPanelOpen ? full : 0}px` }],
      { duration, easing, fill: "forwards" },
    );
    rightPanelAnimation.current = animation;
    animation.onfinish = () => {
      if (rightPanelAnimation.current !== animation) return;
      if (rightPanelOpen) {
        animation.cancel();
        rightPanelAnimation.current = null;
        endRightPanelTransition.current?.();
        endRightPanelTransition.current = null;
        content.style.width = "";
        releaseRightPanelChat();
      } else {
        setRightPanelClosing(false);
      }
    };
  }, [releaseRightPanelChat, rightPanelOpen, rightPanelRef]);
  // A slid-out panel holds its last frame until it is hidden, in the same
  // commit, so it never flashes back in place.
  useLayoutEffect(() => {
    if (rightPanelClosing || rightPanelOpen) return;
    rightPanelAnimation.current?.cancel();
    rightPanelAnimation.current = null;
    endRightPanelTransition.current?.();
    endRightPanelTransition.current = null;
    const content = rightPanelRef.current?.firstElementChild;
    if (content instanceof HTMLElement) {
      content.style.width = "";
    }
    releaseRightPanelChat();
  }, [releaseRightPanelChat, rightPanelClosing, rightPanelOpen, rightPanelRef]);
  // The same shared stats the sidebar's Changes tab reads, so the toggle
  // that opens it can carry its dot.
  const showRightPanelToggle =
    insetLayout && !settingsOpen && looksLikeProject(sidebarCwd);
  rightPanelToggleRef.current =
    showRightPanelToggle && !(monoCovers && monoViewMono) && !activeAppView
      ? onToggleRightPanel
      : null;
  const rightPanelChanges = useProjectDiffStats(
    gitCwd || sidebarCwd,
    showRightPanelToggle && isLocalProject(sidebarCwd),
  );
  // A new session takes over from a Mono in view.
  const onNewFromTitleBar = () => {
    if (monoViewIdRef.current) closeMonoView();
    onNew();
  };
  const monoTabStack = {
    viewId: monoViewId,
    name: monoViewMono ? monoLook(monoViewMono).name : undefined,
    overviewOpen: monoOverviewOpen,
    onToggleOverview: onToggleMonoOverview,
    onOpenSettings: onOpenMonoViewSettings,
    isSession: isMonoSession,
    shownSessionActive: monoShownSessionActive,
    activityTurnId: monoActivityShownTurnId,
    launchedSessions: monoLaunchedSessions,
    shownSessionId: shownMonoSessionId,
    onShowActivity: onShowMonoActivity,
    onOpenArtifact: onOpenMonoArtifact,
    onOpenDiff: onOpenMonoDiff,
    onCommitChanges: onCommitMonoChanges,
    onOpenSession: onOpenMonoSession,
    inset: insetLayout,
  };
  const workspaceTitleBar = (
    <TitleBar
      // A Mono in full view stands apart from the project's tabs, except
      // in the inset layout, where it is one of them.
      tabs={monoCovers && !insetLayout ? NO_TITLE_TABS : titleTabs}
      content={
        insetLayout && settingsOpen ? (
          <div
            ref={setSettingsHeaderHost}
            data-settings-title
            className="flex h-full min-w-0 flex-1"
          />
        ) : undefined
      }
      mono={
        monoCovers && monoViewMono && monoViewSession
          ? {
              look: monoLook(monoViewMono),
              state: monoState(monoViewSession, t),
            }
          : undefined
      }
      // The inset layout keeps these in the Mono's pane, under its tab.
      onToggleMonoOverview={
        monoCovers && !insetLayout ? onToggleMonoOverview : undefined
      }
      monoOverviewOpen={monoOverviewOpen}
      onOpenMonoSettings={
        monoCovers && !insetLayout ? onOpenMonoViewSettings : undefined
      }
      hideWindowControls={
        (monoCovers && monoOverviewOpen && !!monoOverviewPanel) || fullscreen
      }
      activeId={
        monoViewSession
          ? insetLayout
            ? (monoViewTabId ?? "")
            : ""
          : insetLayout && activeAppView
            ? appViewTabId(activeAppView)
            : activeTabId
      }
      cwd={sidebarCwd}
      projectRailOpen={projectRailOpen}
      sessionSidebarOpen={sessionSidebarOpen}
      inset={insetLayout}
      rightPanelOpen={rightPanelOpen}
      onToggleRightPanel={showRightPanelToggle ? onToggleRightPanel : undefined}
      rightPanelDot={(rightPanelChanges?.files ?? 0) > 0}
      rightPanelUnavailable={!!activeAppView}
      canGoBack={!!monoViewId || tabVisitNav.canBack}
      canGoForward={tabVisitNav.canForward}
      onGoBack={onRailBack}
      onGoForward={onRailForward}
      onToggleSidebar={onToggleSidebar}
      onToggleSessionSidebar={onToggleSessionSidebar}
      onSelect={onSelectTitleTab}
      onNewTerminal={onNewTerminal}
      onNewSession={
        !settingsOpen && looksLikeProject(sidebarCwd)
          ? onNewFromTitleBar
          : undefined
      }
      onGoToFile={onGoToFile}
      onOpenSettings={onOpenSettings}
      onOpenInbox={onOpenInbox}
      onOpenNotes={notesEnabled ? onOpenNotes : undefined}
      onClose={onCloseDisplayedTab}
      onCloseMany={onCloseDisplayedTabs}
      onCloseAll={onCloseAllDisplayedTabs}
      onArchiveTab={onArchiveTitleTab}
      onDeleteTab={onDeleteTitleTab}
      onReorder={onReorderDisplayedTabs}
      onPlaceOnPane={onPlaceTabOnPane}
      onPinFile={onPinFile}
      recents={recents}
      onSelectProject={onSelectProject}
    />
  );

  const sessionSidebar = (
    <Sidebar
      cwd={sidebarCwd}
      gitCwd={gitCwd}
      worktreeTabStats={worktreeTabStats}
      onSelectWorkspace={onSelectWorkspace}
      workspaceSwitchPending={
        workspaceNavigation.pending?.project === sidebarCwd
      }
      workspaceSwitchError={
        workspaceNavigation.error?.project === sidebarCwd
          ? workspaceNavigation.error.message
          : undefined
      }
      explorerRootLabel={explorerRootLabel}
      open={sessionSidebarOpen}
      tab={insetLayout ? "sessions" : sidebarTab}
      onTabChange={setSidebarTab}
      rightPanel={
        insetLayout && !settingsOpen && !monoCovers
          ? {
              host: rightPanelHost,
              open: rightPanelOpen || rightPanelClosing,
              tab: rightPanelTab,
              onTabChange: showRightPanel,
            }
          : undefined
      }
      filesSearchOpen={filesSearchOpen}
      onFilesSearchOpenChange={setFilesSearchOpen}
      onOpenFilesSearch={onFindInProject}
      searchFocusToken={searchFocusToken}
      sessions={sidebarHistory}
      busySessionIds={busySessionIds}
      approvalSessionIds={approvalSessionIds}
      activeSessionId={activeSessionId}
      status={historyFailed ? "error" : "idle"}
      pending={historyPending}
      onSelectSession={onSelectHistorySession}
      onSelectRemoteSession={onSelectRemoteSession}
      onRemoteSessionDeleted={onRemoteSessionDeleted}
      onPrefetchSession={onPrefetchHistorySession}
      onSessionNavigationOrder={onSessionNavigationOrder}
      onPlaceSessionOnPane={onPlaceSessionOnPane}
      onRenameSession={onRenameHistorySession}
      onArchiveSession={onArchiveHistorySession}
      onArchiveSessions={onArchiveHistorySessions}
      onPinSession={onPinHistorySession}
      onPinSessions={onPinHistorySessions}
      onSetSessionLinkedWorkItem={onSetHistorySessionLinkedWorkItem}
      reminders={sessionReminders.reminders}
      onSetReminders={sessionReminders.schedule}
      onCancelReminders={sessionReminders.cancel}
      onDeleteSession={onDeleteHistorySession}
      onDeleteSessions={onDeleteHistorySessions}
      onOpenFile={onOpenFile}
      onOpenTerminal={onOpenTerminal}
      onFileMoved={onFileMoved}
      onFileDeleted={onFileDeleted}
      canGoBack={
        !!monoViewId ||
        tabVisitNav.canBack ||
        searchViewOpen ||
        settingsOpen ||
        inboxViewOpen ||
        notesViewOpen ||
        automationsViewOpen
      }
      canGoForward={tabVisitNav.canForward}
      onGoBack={onRailBack}
      onGoForward={onRailForward}
      onOpenDiff={onOpenWorkingTreeDiff}
      onOpenAllChanges={onOpenAllChanges}
      onOpenCommit={onOpenCommit}
      selectedDiffPath={
        activeTab ? selectedChangePath(activeTab, gitCwd) : undefined
      }
      selectedDiffKind={activeTab ? selectedChangeKind(activeTab) : undefined}
      selectedCommitSha={activeTab ? selectedCommitSha(activeTab) : undefined}
      textHarness={pickTextHarness(active?.harness)}
      recents={recents}
      busyProjectPaths={busyProjectPaths}
      liveAgents={liveAgents}
      onSelectAgent={onSelectLiveAgent}
      onSelectProject={onSelectProject}
      onOpenProject={pickProject}
      onRemoveProject={onRemoveProject}
      monos={sidebarMonos}
      monoViewActive={monoCovers}
      onNew={onNew}
      openSessions={openProjectSessions}
      onNewTerminal={onNewTerminal}
      onSearch={onOpenSearch}
      onOpenInbox={onOpenInbox}
      onOpenInboxItem={onOpenLinkedWorkItem}
      onOpenNotes={notesEnabled ? onOpenNotes : undefined}
      onOpenAutomations={onOpenAutomations}
      onGoToFile={onGoToFile}
      searchActive={searchViewOpen}
      inboxActive={inboxViewOpen}
      notesActive={notesViewOpen}
      automationsActive={automationsViewOpen}
      notesEnabled={notesEnabled}
      // The inset layout has no project rail: the sidebar header's menu
      // switches projects.
      projectRailOpen={!insetLayout && projectRailOpen}
      compactProjectRail={!insetLayout && compactProjectRail}
      titleBarAbove={insetLayout}
      inset={insetLayout}
      onToggleProjectRail={onToggleProjectRail}
      unseenFinishedIds={unseenFinishedIds}
      inboxUnseen={inboxUnseen}
      linkedSessionUpdateIds={linkedSessionUpdateIds}
      settingsOpen={settingsOpen}
      settingsSection={settingsSection}
      onOpenSettings={onOpenSettings}
      onOpenNotificationSettings={onOpenNotificationSettings}
      onSelectSettingsSection={onSelectSettingsSection}
      onCloseSettings={onCloseSettings}
      updateNotice={updateNotice}
      onOpenWhatsNew={onOpenWhatsNew}
      onDismissUpdate={onDismissUpdate}
    />
  );

  const usageFooter =
    (chromeSurfaceOpen && !(insetLayout && activeAppView)) ||
    (monoCovers && !insetLayout) ? null : (
      <UsageFooter
        pressureSlot={setPressureChipHost}
        providers={usageProviders}
        session={usageSession}
        // A Mono in full view has no terminal of its own.
        terminals={monoCovers ? undefined : runningTerminals}
        terminalOpen={!monoCovers && runningTerminalOpen}
        onToggleTerminal={onToggleRunningTerminal}
        onNewTerminal={
          !monoCovers && isLocalProject(projectCwd) ? onNewTerminal : undefined
        }
        onToggleProjectTerminal={
          !monoCovers && isLocalProject(projectCwd)
            ? onToggleProjectTerminal
            : undefined
        }
        projectTerminalActive={
          !monoCovers &&
          !!currentProjectDock &&
          currentProjectDock.pane.files.length > 0
        }
        projectTerminalOpen={!monoCovers && !!currentProjectDock?.open}
        inset={insetLayout}
      />
    );

  return (
    <SessionStateContext.Provider value={sessionState}>
      <OrchestrationActions.Provider value={orchestrationActions}>
        <OrchestrationWorkers.Provider value={orchestrationWorkers}>
          <WorkspaceFrame
            insetLayout={insetLayout}
            windowTitleBar={titleBarSpansWindow ? workspaceTitleBar : null}
            sidebar={sessionSidebar}
            setInsetRailHost={setInsetRailHost}
            rightPanel={
              insetLayout ? (
                // Part of the card: the project tools beside the workspace,
                // behind a hairline.
                <WorkspaceRightPanel
                  closing={rightPanelClosing}
                  shown={insetRightPanelShown}
                  resize={rightPanelResize}
                  setRef={setRightPanelRef}
                  setHost={setRightPanelHost}
                  labels={{
                    tools: t("shell.rail.project_tools"),
                    resize: t("shell.rail.resize_sidebar"),
                  }}
                />
              ) : null
            }
            footer={
              insetLayout
                ? (usageFooter ?? (
                    // Settings has no footer, so the card runs down to the same
                    // gutter as its right edge.
                    <div
                      className={`${settingsOpen ? "h-1.5" : "h-[30px]"} shrink-0`}
                    />
                  ))
                : null
            }
            overlays={
              <WorkspaceOverlays
                filePickerOpen={filePickerOpen}
                filePickerResetToken={filePickerResetToken}
                filesCwd={filesCwd}
                openFilePaths={openFilePaths}
                filePickerInitialQuery={filePickerInitialQuery}
                onOpenFile={onOpenFile}
                onReload={() => actions.current.onReload()}
                onCloseFilePicker={closeFilePicker}
                sessionDelete={sessionDeleteDialog}
                onCloseSessionDelete={() => settleSessionDeleteDialog(false)}
                onConfirmSessionDelete={confirmSessionDelete}
                reminderNoticesHeight={reminderNoticesHeight}
                harnessUpdateHeight={harnessUpdateHeight}
                onHarnessUpdateHeight={setHarnessUpdateHeight}
                sessionsRef={sessionsRef}
                onStopAgent={(id) => onStop(id, true)}
                onStopSession={onStop}
                onPressureChange={transcriptPool.setResourcePressure}
                pressureChipHost={pressureChipHost}
                insetLayout={insetLayout}
                approvalNotices={hiddenApprovalToasts}
                onFocusApprovalSession={onOpenApprovalSession}
                onApproval={onApproval}
                reminderNotices={{
                  reminders: sessionReminders.due,
                  error: sessionReminders.error,
                  onOpen: sessionReminders.open,
                  onSnooze: sessionReminders.schedule,
                  onDismiss: sessionReminders.cancel,
                  onRetry: sessionReminders.refresh,
                  onOpenSettings: () =>
                    openSettings("general", "notifications"),
                }}
                onReminderNoticesHeight={setReminderNoticesHeight}
                whatsNewVersion={whatsNewVersion}
                onCloseWhatsNew={() => setWhatsNewVersion(null)}
                remoteProjectDialogOpen={remoteProjectDialogOpen}
                onCancelRemoteProject={() => setRemoteProjectDialogOpen(false)}
                onOpenRemoteProject={(key) => {
                  setRemoteProjectDialogOpen(false);
                  onSelectProject(key);
                }}
              />
            }
          >
            <div
              className={
                searchViewOpen ||
                settingsOpen ||
                inboxViewOpen ||
                notesViewOpen ||
                automationsViewOpen
                  ? "hidden"
                  : "flex min-h-0 min-w-0 flex-1 flex-col"
              }
              aria-hidden={
                searchViewOpen ||
                settingsOpen ||
                inboxViewOpen ||
                notesViewOpen ||
                automationsViewOpen
              }
              inert={
                searchViewOpen ||
                settingsOpen ||
                inboxViewOpen ||
                notesViewOpen ||
                automationsViewOpen ||
                undefined
              }
            >
              {!fullscreen ? (
                <MenuBar
                  onNew={onNew}
                  onNewTerminal={onNewTerminal}
                  onToggleTerminal={onToggleProjectTerminal}
                  onGoToFile={onGoToFile}
                  onToggleSidebar={onToggleSidebar}
                  onToggleSessionSidebar={onToggleSessionSidebarShortcut}
                  onShowSourceControl={onToggleChanges}
                  onCloseCurrentTab={
                    activeTabId ? () => onCloseTab(activeTabId) : undefined
                  }
                  onCloseOtherTabs={onCloseOtherTabs}
                  onCloseAllTabs={onCloseAllTabs}
                  onPickProject={pickProject}
                  onFindInProject={onFindInProject}
                  onSearch={onOpenSearch}
                  onOpenInbox={onOpenInbox}
                  onOpenNotes={notesEnabled ? onOpenNotes : undefined}
                  onZoomIn={() => {
                    const next = saveUiScale(zoomInUiScale(loadUiScale()));
                    void applyUiScale(next);
                  }}
                  onZoomOut={() => {
                    const next = saveUiScale(zoomOutUiScale(loadUiScale()));
                    void applyUiScale(next);
                  }}
                  onZoomReset={() => {
                    saveUiScale(UI_SCALE_DEFAULT);
                    void applyUiScale(UI_SCALE_DEFAULT);
                  }}
                  onToggleFullscreen={toggleFullscreen}
                />
              ) : null}
              <div className="flex min-h-0 min-w-0 flex-1">
                <div className="flex min-h-0 min-w-0 flex-1 flex-col">
                  {titleBarInBody ? workspaceTitleBar : null}

                  <main className="relative flex min-h-0 min-w-0 flex-1">
                    <div
                      ref={dockGridRef}
                      className="grid h-full min-h-0 min-w-0 flex-1"
                    >
                      <WorkspaceDock
                        docks={projectTerminals}
                        closingShown={dockClosingShown}
                        monoCovers={monoCovers}
                        projectCwd={projectCwd}
                        focused={projectTerminalFocused}
                        onFocus={focusProjectTerminal}
                        onHide={onHideProjectTerminal}
                        onSideChange={onProjectTerminalSide}
                        onSizePaint={paintDockSize}
                        onSizeCommit={commitDockSize}
                        onAddTerminal={onNewTerminal}
                        onSelectTerminal={onSelectProjectTerminal}
                        onCloseTerminal={onCloseProjectTerminal}
                        onCloseOtherTerminals={onCloseOtherProjectTerminals}
                        onReorderTerminals={onReorderProjectTerminals}
                        onTerminalMetaChange={onTerminalMetaChange}
                      />
                      <WorkspaceTabStack
                        tabs={tabs}
                        sessions={sessions}
                        activeTabId={activeTabId}
                        activeSessionId={active?.id}
                        monoCovers={monoCovers}
                        inboxViewOpen={inboxViewOpen}
                        monoViewId={monoViewId}
                        projectTerminalFocused={projectTerminalFocused}
                        composerFocused={composerFocused}
                        composerFocusToken={composerFocusToken}
                        dirtyFiles={dirtyFiles}
                        fileErrorCounts={fileErrorCounts}
                        sessionProps={sessionPaneProps}
                        paneProps={paneProps}
                        onPaneRatio={onRatio}
                        mono={monoTabStack}
                      />
                    </div>
                    <LinkedWorkItemPanels
                      panels={[...linkedWorkItemPanels.values()]}
                      activeSessionId={activeLinkedWorkItemPanel?.sessionId}
                      hidden={
                        searchViewOpen ||
                        settingsOpen ||
                        inboxViewOpen ||
                        notesViewOpen ||
                        automationsViewOpen ||
                        !!monoViewId
                      }
                      repairSessions={repairSessions}
                      onRepairChecks={onRepairChecks}
                      onOpenInboxSession={onOpenInboxSession}
                      recents={recents}
                      onClosePanel={closeLinkedWorkItemPanel}
                    />
                  </main>
                </div>
                {monoCovers ? monoOverviewPanel : null}
                {monoSettingsDialog}
              </div>
            </div>
            <WorkspaceAppViews
              insetLayout={insetLayout}
              openAppViews={openAppViews}
              notesEnabled={notesEnabled}
              searchOpen={searchViewOpen}
              inboxOpen={inboxViewOpen}
              notesOpen={notesViewOpen}
              automationsOpen={automationsViewOpen}
              settingsOpen={settingsOpen}
              recents={recents}
              projectRailOpen={projectRailOpen}
              compactProjectRail={compactProjectRail}
              onToggleSidebar={onToggleSidebar}
              gitCwd={gitCwd}
              sidebarCwd={sidebarCwd}
              projectCwd={projectCwd}
              appViewScope={appViewScope}
              projectHistory={projectHistory}
              searchFocusToken={searchViewFocusToken}
              sessions={sessions}
              inboxSessions={inboxRelatedSessions}
              repairSessions={repairSessions}
              onRepairChecks={onRepairChecks}
              inboxAskPortal={inboxAskPortal}
              composerFocused={composerFocused}
              composerFocusToken={composerFocusToken}
              sessionProps={sessionPaneProps}
              notesSessionId={activeSessionId}
              onLeaveSearch={onLeaveSearch}
              onOpenFile={onOpenFile}
              onOpenSearchSession={(sessionId, blockId, query) => {
                if (blockId) requestTranscriptJump(sessionId, blockId, query);
                void onSelectHistorySession(sessionId);
              }}
              onOpenProject={onSelectProject}
              onLeaveInbox={onLeaveInbox}
              onStartInboxItem={onStartInboxItem}
              onAskInboxItem={onAskInboxItem}
              onRestartInboxAsk={onRestartInboxAsk}
              onAskMount={setInboxAskPortal}
              onOpenInboxSession={onOpenInboxSession}
              onOpenInboxIntegrations={onOpenInboxIntegrations}
              onLeaveNotes={onLeaveNotes}
              onLeaveAutomations={onLeaveAutomations}
              onLaunchAutomation={(automation, run) =>
                launchAutomation(automation, run, true)
              }
              onOpenAutomationSession={onOpenAutomationSession}
              settingsSection={settingsSection}
              settingsAnchor={settingsAnchor}
              notificationProjectPath={notificationProjectPath}
              notificationSettingsRequest={notificationSettingsRequest}
              settingsHeaderHost={settingsHeaderHost}
              onCloseSettings={onCloseSettings}
              onSelectSettingsSection={onSelectSettingsSection}
              onOpenArchivedSession={onOpenArchivedSession}
              onArchiveHistorySession={onArchiveHistorySession}
              onDeleteHistorySession={onDeleteHistorySession}
              onRestoreProject={onRestoreProject}
              onDeleteProject={(path) =>
                onRemoveProject(path, { purgeData: true })
              }
              onOpenWhatsNew={onOpenWhatsNew}
              collapsedProjectRailMode={collapsedProjectRailMode}
              onCollapsedProjectRailModeChange={setCollapsedProjectRailMode}
              onRemoveWorktree={onRemoveWorktree}
              onCheckWorktreeRemoval={onCheckWorktreeRemoval}
              onDeleteWorktreeSessions={onDeleteWorktreeSessions}
              sidebarHistory={sidebarHistory}
            />
            {insetLayout ? null : usageFooter}
          </WorkspaceFrame>
          <TranscriptPoolOutlet pool={transcriptPool} />
          <GlobalOverlays
            failedProjectRemoval={failedProjectRemoval}
            onDismissProjectRemoval={() => setFailedProjectRemoval(null)}
            message={t("project.remove.incomplete")}
          />
        </OrchestrationWorkers.Provider>
      </OrchestrationActions.Provider>
    </SessionStateContext.Provider>
  );
}
