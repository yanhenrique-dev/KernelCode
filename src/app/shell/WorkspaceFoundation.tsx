import type { WorkspaceSurfacesState } from "./useWorkspaceSurfaces";
import type { WorktreeFocus } from "../../features/source-control/model/worktreeFocus";
import type { Worktree } from "../overlays/worktreeModel";

import { useHarnessEvents } from "../hooks/useHarnessEvents";
import { AutomationsView } from "../ui/WorkspaceAppViews";
import { InboxView } from "../ui/WorkspaceAppViews";
import { NotesView } from "../ui/WorkspaceAppViews";
import { LinkedWorkItemPanel } from "../overlays/LinkedWorkItemPanels";
import { useWorkspaceNavigation } from "../hooks/useWorkspaceNavigation";
import type { Submit } from "../model/submission";
import { useCallback } from "react";
import { useEffect } from "react";
import { useRef } from "react";
import { useState } from "react";
import { lastUserBlockId } from "../model/titleTabFacts";
import { stopHarnessTextPrompts } from "../../integrations/harness";
import { createEditedResendCoordinator } from "../../features/sessions/model/editLastTurn";
import { rememberProjectLocation } from "../../features/projects/data/projectLocation";
import { synchronizeProjectLocation } from "../../features/projects/data/projectLocation";
import type { Session } from "../../features/sessions/model/session";
import { persistFingerprint } from "../../features/sessions/data/sessionStore";
import { TranscriptPool } from "../../features/sessions/ui/TranscriptPool";
import { emptyTabVisitHistory } from "../../features/workspace/model/tabVisitHistory";
import { loadNotes } from "../../features/notes";
import { listAutomations } from "../../features/automations/data/automations";
import { preloadNavigationWhenIdle } from "../model/preloadNavigation";
import { reconcileProjectReturn } from "../../features/projects/model/projectReturn";
import type { ProjectReturnMemory } from "../../features/projects/model/projectReturn";

export type WorkspaceLateBindings = {
  activateTab: (
    id: string,
    paneId?: string,
    reason?: "session" | "workspace",
  ) => void;
  createWorkspaceTab: (cwd: string, focus?: WorktreeFocus) => string;
  onWorktreeChange: (
    sessionId: string,
    tree: Worktree,
    fromComposer?: boolean,
    isCurrent?: () => boolean,
  ) => Promise<void>;
};

type LateBindingsRef = { current: WorkspaceLateBindings };

export function useWorkspaceFoundation(
  state: WorkspaceSurfacesState,
  late: LateBindingsRef,
) {
  const {
    activeTabId,
    activeTabIdRef,
    automationsViewOpen,
    btwRequestsRef,
    closeMonoView,
    inboxAskPortal,
    inboxViewOpen,
    monoViewId,
    notesEnabled,
    notesViewOpen,
    projectCwd,
    recents,
    resumed,
    searchViewOpen,
    sessionState,
    sessions,
    sessionsRef,
    setActiveTabIdState,
    setComposerFocused,
    setHistory,
    setNotesViewOpen,
    settingsOpen,
    shownMonoSessionId,
    tabWorkspace,
    tabs,
    tabsRef,
    windowTransfer,
    workspacePins,
  } = state;

  // These callbacks are declared later in the workspace hook chain. The
  // wrappers keep the original late binding without changing identity use.
  const onWorktreeChange = (
    sessionId: string,
    tree: Worktree,
    fromComposer = false,
    isCurrent: () => boolean = () => true,
  ) => late.current.onWorktreeChange(sessionId, tree, fromComposer, isCurrent);
  const activateTab = (
    id: string,
    paneId?: string,
    reason: "session" | "workspace" = "session",
  ) => late.current.activateTab(id, paneId, reason);
  const createWorkspaceTab = (cwd: string, focus?: WorktreeFocus) =>
    late.current.createWorkspaceTab(cwd, focus);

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

  return {
    ...state,
    workspaceNavigation,
    setActiveTabId,
    projectCwdRef,
    searchViewOpenRef,
    inboxViewOpenRef,
    notesViewOpenRef,
    automationsViewOpenRef,
    settingsOpenRef,
    sessionNavigationIdsRef,
    projectReturnRef,
    readProjectReturnMemory,
    tabVisitRef,
    tabVisitFromHistoryRef,
    tabVisitNav,
    setTabVisitNav,
    turnGen,
    editedResends,
    lastPersisted,
    lastBoundProvider,
    lastPersistedUserBlock,
    inFlightSyncKey,
    sawInFlight,
    workspaceSyncKey,
    observedSessions,
    pendingPersist,
    removingSessionIds,
    saveConflicts,
    saveFailures,
    loadedSessionCache,
    sessionLoads,
    sessionLoadEpochs,
    openingSessionIds,
    activeSessionPrefetch,
    transcriptPool,
    harnessEvents,
    skipForgetSessionIds,
    projectLocationSyncs,
    submitAfterProjectSyncRef,
  };
}


export type WorkspaceFoundationState = ReturnType<typeof useWorkspaceFoundation>;
