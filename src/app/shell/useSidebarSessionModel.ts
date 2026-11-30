import { useEffect, useLayoutEffect, useMemo, useRef } from "react";

import type { Translate } from "../../shared/lib/locale";
import type { SessionSummary } from "../../features/sessions/data/sessionStore";
import {
  mergeFolderSessionSummaries,
  reorderSessionFolders,
  saveSessionFolders,
} from "../../features/sessions/model/sessionFolders";
import {
  harnessesInSessions,
  hasActiveSessionFilters,
} from "../../features/sessions/model/sessionFilters";
import type { SessionReminder } from "../../features/sessions/model/sessionReminders";
import {
  inWorktreeFocus,
  useWorktreeFocus,
} from "../../features/source-control/model/worktreeFocus";
import { isMonoSession } from "../../features/monos/model/mono";
import { isHabitRun } from "../../features/monos/model/monoHabits";
import { useSortable } from "../../shared/hooks/useSortable";
import {
  buildSidebarSessionList,
  filterSidebarSessions,
} from "./sidebarSessionList";
import {
  groupStartedSessions,
  NO_STARTED_SESSIONS,
  startedSessionCaller,
} from "./startedSessions";
import type { SidebarSessionState } from "./useSidebarSessionState";
import type { SessionInsertMotion } from "./SidebarSessionRow";
import { EMPTY_OPEN_SESSIONS } from "./SidebarProps";

type Options = {
  cwd: string;
  inset: boolean;
  t: Translate;
  state: SidebarSessionState;
  projectSessions: SessionSummary[];
  openSessions: readonly SessionSummary[];
  reminders: readonly SessionReminder[];
  remoteProject: boolean;
  activeListedSessionId?: string;
  busySessionIds: Set<string>;
  approvalSessionIds: Set<string>;
  onSessionNavigationOrder?: (ids: readonly string[]) => void;
};

/**
 * The session list's derived model: visible rows, folders and groups, the
 * window of loose rows, the navigation order and the started-session tree.
 * Pure derivations keep the component free of list rules.
 */
export function useSidebarSessionModel({
  cwd,
  inset,
  t,
  state,
  projectSessions,
  openSessions,
  reminders,
  remoteProject,
  activeListedSessionId,
  busySessionIds,
  approvalSessionIds,
  onSessionNavigationOrder,
}: Options) {
  const worktreeFocus = useWorktreeFocus(cwd);
  const focusedWorktree = remoteProject ? undefined : worktreeFocus;
  const listableSessions = useMemo(
    () =>
      mergeFolderSessionSummaries(
        projectSessions,
        remoteProject ? EMPTY_OPEN_SESSIONS : openSessions,
        state.sessionFolders,
      ).filter(
        (session) =>
          !isMonoSession(session.id) &&
          !("ephemeral" in session && session.ephemeral) &&
          !isHabitRun(session.id) &&
          !session.orchestrationLeadId &&
          inWorktreeFocus(session, focusedWorktree),
      ),
    [
      projectSessions,
      remoteProject,
      openSessions,
      state.sessionFolders,
      focusedWorktree,
    ],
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
        filters: state.sessionFilters,
        query: state.searchQuery,
        now: state.now,
        busySessionIds,
        approvalSessionIds,
        unseenFinishedIds: state.unseenFinishedIds,
        t,
      }),
    [
      listedSessions,
      state.sessionFilters,
      state.searchQuery,
      state.now,
      busySessionIds,
      approvalSessionIds,
      state.unseenFinishedIds,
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
  const filtersActive = hasActiveSessionFilters(state.sessionFilters);
  const searchNarrowed = Boolean(state.searchQuery.trim());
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
      collapsed: state.reminderSessionsCollapsed,
    }),
    [reminders, state.reminderSessionsCollapsed],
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
        sessionFolders: state.sessionFolders,
        sessionListLimit: state.sessionListLimit,
        activeListedSessionId,
        pinnedSessionsCollapsed: state.pinnedSessionsCollapsed,
        reminderIds,
        reminderGroup,
        inset,
        now: state.now,
        searchNarrowed,
        t,
      }),
    [
      listedVisibleSessions,
      state.sessionFolders,
      state.sessionListLimit,
      activeListedSessionId,
      state.pinnedSessionsCollapsed,
      reminderIds,
      reminderGroup,
      inset,
      state.now,
      searchNarrowed,
      t,
    ],
  );
  const sessionNavigationKey = sessionNavigationIds.join("\0");
  useEffect(() => {
    onSessionNavigationOrder?.(sessionNavigationIds);
  }, [onSessionNavigationOrder, sessionNavigationIds]);
  const sessionListKey = `${cwd}\0${state.sessionFilters.showArchived}\0${state.sessionFilters.time}\0${state.sessionFilters.hiddenHarnesses.join(",")}\0${state.sessionFilters.status.working}\0${state.sessionFilters.status.needsApproval}\0${state.sessionFilters.status.done}\0${state.searchQuery}`;
  const sessionHarnesses = useMemo(
    () => harnessesInSessions(projectSessions),
    [projectSessions],
  );
  const narrowedByUser = searchNarrowed || filtersActive;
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
      state.setSessionFolders((current) => {
        const next = reorderSessionFolders(current, ids);
        if (next === current) return current;
        saveSessionFolders(cwd, next);
        return next;
      });
    },
    { axis: "y" },
  );
  const hasUnseenFinished = useMemo(
    () =>
      listedSessions.some((session) => state.unseenFinishedIds.has(session.id)),
    [listedSessions, state.unseenFinishedIds],
  );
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

  return {
    listableSessions,
    listedSessions,
    visibleSessions,
    startedSessions,
    freshStarted,
    listedVisibleSessions,
    filtersActive,
    searchNarrowed,
    reminderIds,
    reminderGroup,
    shownUngroupedCount,
    sessionListEntries,
    firstLooseSessionIndex,
    firstGroupIndex,
    groupFollows,
    looseSessionLabels,
    sessionNavigationIds,
    sessionNavigationKey,
    sessionListKey,
    sessionHarnesses,
    narrowedByUser,
    visibleFolderIds,
    folderSortable,
    hasUnseenFinished,
    sessionInsertMotion,
    hasMoreSessions,
  };
}

export type SidebarSessionModel = ReturnType<typeof useSidebarSessionModel>;
