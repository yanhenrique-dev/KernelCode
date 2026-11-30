import type { WorkspaceSessionSurfacesState } from "./useWorkspaceSessionSurfaces";
import type { WorkspaceLateBindings } from "./WorkspaceFoundation";

import { useProjectOpenActions } from "../overlays/useProjectOpenActions";
import { useProjectRemoval } from "../overlays/useProjectRemoval";
import { useSessionDeleteActions } from "../overlays/useSessionDeleteActions";
import { useSessionRemovalTransaction } from "../overlays/useSessionRemovalTransaction";
import { useWorktreeSwitch } from "../overlays/useWorktreeSwitch";
import { useSessionWorkspaceChanges } from "../hooks/useSessionWorkspaceChanges";
import { useProjectFileHandlers } from "../hooks/useProjectFileHandlers";
import { rebaseCiRepairs } from "../../features/inbox/model/ciRepairTracking";
import { orchestrator } from "../../features/orchestration/model/orchestration";
import { useCallback } from "react";
import { newTab } from "../../features/workspace/model/layout";
import { notifyDirsChanged } from "../../features/files/model/fileTree";
import { pathKey } from "../../shared/lib/paths";
import { rebaseProjectData } from "../../features/projects/model/projectData";
import { normalizeProjectPath } from "../../features/projects/model/recents";
import { replaceProjectPath } from "../../features/projects/model/recents";
import { sameProjectPath } from "../../features/projects/model/recents";
import { rebaseProjectSessions } from "../../features/sessions/data/sessionStore";
import { rebaseMonoProjects } from "../../features/monos/model/mono";

export function useWorkspaceProjectActions(
  state: WorkspaceSessionSurfacesState,
  late: { current: WorkspaceLateBindings },
) {
  const {
    activateTab,
    activeTabId,
    activeTabIdRef,
    appendTab,
    archiveProviderSessionQuietly,
    automationsViewOpenRef,
    closeMonoView,
    deleteDialog,
    dirtyFilesRef,
    filePickerOpenRef,
    history,
    inboxViewOpenRef,
    insertBeside,
    invalidateLoadedSession,
    lastMonoIdRef,
    lastPersisted,
    loadedSessionCache,
    monoViewIdRef,
    notesViewOpenRef,
    onRemoveWorktree,
    pendingPersist,
    persistSession,
    projectCwdRef,
    projectOfTab,
    projectTerminalFocusedRef,
    projectTerminalsRef,
    purgeProviderSession,
    purgeProviderSessionQuietly,
    readProjectReturnMemory,
    refreshHistory,
    removingSessionIds,
    removingWorktreePaths,
    searchViewOpenRef,
    sessionLoads,
    sessionsRef,
    setActiveTabId,
    setAutomationsViewOpen,
    setComposerFocused,
    setDirtyFiles,
    setFailedProjectRemoval,
    setHistory,
    setInboxViewOpen,
    setLoadedProjects,
    setNotesViewOpen,
    setProjectCwd,
    setProjectTerminals,
    setRecents,
    setSearchViewOpen,
    setSessions,
    setSidebarTabSelection,
    setStoredLinkedSessions,
    setTabs,
    settingsOpenRef,
    sidebarCwd,
    sidebarCwdRef,
    stopSessionForRemoval,
    switchingWorktrees,
    t,
    tabCloseScope,
    tabsRef,
    turnGen,
    whatsNewVersionRef,
    workspaceNavigation,
    workspacePins,
  } = state;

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

  late.current.onWorktreeChange = onWorktreeChange;

  return {
    ...state,
    sessionDeleteDialog,
    settleSessionDeleteDialog,
    onRemoveHistorySession,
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
    onCwdChange,
    onBranchChange,
    onWorkspaceModeChange,
    onWorktreeBaseChange,
    onComposerWorktreeChange,
    onSelectProject,
    pickProject,
    onSelectWorkspace,
    onRemoveProject,
    onRestoreProject,
    onFileMoved,
    onFileDeleted,
    applyProjectLocationChange,
  };
}


export type WorkspaceProjectActionsState = ReturnType<typeof useWorkspaceProjectActions>;
