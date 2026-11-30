import {
  useEffect,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";

import {
  loadPinnedSessionsCollapsed,
  loadReminderSessionsCollapsed,
  loadSessionFolders,
  pruneSessionFolders,
  saveSessionFolders,
  subscribeSessionFolders,
  type SessionFolder,
} from "../../features/sessions/model/sessionFolders";
import type { SessionSummary } from "../../features/sessions/data/sessionStore";
import { remoteSessionFor } from "../../features/connections/model/connections";

type Options = {
  cwd: string;
  projectSessions: readonly SessionSummary[];
  openSessions: readonly SessionSummary[];
  activeListedSessionId?: string;
  activeSessionId?: string;
  pending: boolean;
  status: string;
  remoteProject: boolean;
  remoteLoaded: boolean;
  sessionFolders: SessionFolder[];
  setSessionFolders: Dispatch<SetStateAction<SessionFolder[]>>;
  setPinnedSessionsCollapsed: (collapsed: boolean) => void;
  setReminderSessionsCollapsed: (collapsed: boolean) => void;
  setRenamingFolderId: (id: string | null) => void;
  setFolderMenu: (menu: null) => void;
  setSessionDrop: (drop: null) => void;
  pendingFolderSessionIds: RefObject<Set<string>>;
};

/**
 * Folder persistence for the sidebar: load and subscribe for the project,
 * migrate shell ids to their remote host ids, and drop folders whose sessions
 * are no longer listed.
 */
export function useSidebarSessionFolders({
  cwd,
  projectSessions,
  openSessions,
  activeListedSessionId,
  activeSessionId,
  pending,
  status,
  remoteProject,
  remoteLoaded,
  sessionFolders,
  setSessionFolders,
  setPinnedSessionsCollapsed,
  setReminderSessionsCollapsed,
  setRenamingFolderId,
  setFolderMenu,
  setSessionDrop,
  pendingFolderSessionIds,
}: Options) {
  useEffect(() => {
    setSessionFolders(loadSessionFolders(cwd));
    setPinnedSessionsCollapsed(loadPinnedSessionsCollapsed(cwd));
    setReminderSessionsCollapsed(loadReminderSessionsCollapsed(cwd));
    setRenamingFolderId(null);
    setFolderMenu(null);
    setSessionDrop(null);
    pendingFolderSessionIds.current.clear();
  }, [
    cwd,
    pendingFolderSessionIds,
    setFolderMenu,
    setPinnedSessionsCollapsed,
    setReminderSessionsCollapsed,
    setRenamingFolderId,
    setSessionDrop,
    setSessionFolders,
  ]);

  useEffect(
    () =>
      subscribeSessionFolders(cwd, () => {
        setSessionFolders(loadSessionFolders(cwd));
      }),
    [cwd, setSessionFolders],
  );

  useEffect(() => {
    if (pending || status === "error") return;
    if (remoteProject && !remoteLoaded) return;
    const known = new Set(projectSessions.map((session) => session.id));
    const completedFolderSessions = new Map<string, string>();
    for (const session of remoteProject ? [] : openSessions)
      known.add(session.id);
    if (activeListedSessionId) known.add(activeListedSessionId);
    if (remoteProject && activeSessionId) known.add(activeSessionId);
    if (remoteProject) {
      for (const folder of sessionFolders) {
        for (const shellId of folder.sessionIds) {
          const hostId = remoteSessionFor(shellId);
          if (hostId && known.has(hostId))
            completedFolderSessions.set(shellId, hostId);
        }
      }
    }
    for (const id of pendingFolderSessionIds.current) {
      known.add(id);
      const hostId = remoteProject ? remoteSessionFor(id) : undefined;
      if (hostId && known.has(hostId)) {
        completedFolderSessions.set(id, hostId);
        pendingFolderSessionIds.current.delete(id);
        continue;
      }
      if (
        projectSessions.some((session) => session.id === id) ||
        openSessions.some((session) => session.id === id)
      ) {
        pendingFolderSessionIds.current.delete(id);
      }
    }
    setSessionFolders((current) => {
      const migrated = completedFolderSessions.size
        ? current.map((folder) => ({
            ...folder,
            sessionIds: folder.sessionIds.map(
              (id) => completedFolderSessions.get(id) ?? id,
            ),
          }))
        : current;
      const next = pruneSessionFolders(migrated, known);
      if (next === current) return current;
      saveSessionFolders(cwd, next);
      return next;
    });
  }, [
    activeListedSessionId,
    activeSessionId,
    cwd,
    openSessions,
    pending,
    pendingFolderSessionIds,
    projectSessions,
    remoteLoaded,
    remoteProject,
    sessionFolders,
    setSessionFolders,
    status,
  ]);
}
