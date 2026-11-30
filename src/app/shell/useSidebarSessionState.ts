import { useRef, useState } from "react";

import { useNow } from "../../shared/lib/useNow";
import { LIST_PAGE_SIZE } from "../../shared/lib/listWindow";
import type { SidebarTabId } from "../../features/settings/model/appearance";
import type {
  SessionFolder,
  SessionListDropTarget,
} from "../../features/sessions/model/sessionFolders";
import {
  loadPinnedSessionsCollapsed,
  loadReminderSessionsCollapsed,
  loadSessionFolders,
} from "../../features/sessions/model/sessionFolders";
import { loadSessionSidebarFilters } from "../../features/sessions/model/sessionFilters";
import type { SessionSummary } from "../../features/sessions/data/sessionStore";
import { nextUnseenFinishedSessions } from "../../features/sessions/model/sessionDone";
import { useLockOverscroll } from "../../shared/hooks/useLockOverscroll";

type Options = {
  cwd: string;
  tab: SidebarTabId;
  busySessionIds: Set<string>;
  activeSessionId?: string;
  unseenFinishedIds?: Set<string>;
};

/**
 * The session list's local state: menus, folders, filters, the search field and
 * the unseen-finished markers. Everything here belongs to the sidebar, not to
 * the project store.
 */
export function useSidebarSessionState({
  cwd,
  tab,
  busySessionIds,
  activeSessionId,
  unseenFinishedIds: unseenFinishedIdsProp,
}: Options) {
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

  return {
    now,
    sessionsLock,
    sessionsScrollRef,
    sessionMenu,
    setSessionMenu,
    linkingSession,
    setLinkingSession,
    folderMenu,
    setFolderMenu,
    renamingSessionId,
    setRenamingSessionId,
    renamingFolderId,
    setRenamingFolderId,
    sessionFolders,
    setSessionFolders,
    pinnedSessionsCollapsed,
    setPinnedSessionsCollapsed,
    reminderSessionsCollapsed,
    setReminderSessionsCollapsed,
    sessionDrop,
    setSessionDrop,
    sessionFilters,
    setSessionFilters,
    filterMenu,
    setFilterMenu,
    searchQuery,
    setSearchQuery,
    sessionListLimit,
    setSessionListLimit,
    loadMoreRef,
    searchInputRef,
    pendingFolderSessionIds,
    unseenFinishedIds: unseenFinishedIdsProp ?? unseenFinishedLocalRef.current,
  };
}

export type SidebarSessionState = ReturnType<typeof useSidebarSessionState>;
