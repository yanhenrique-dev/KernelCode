import type { Translate } from "../../shared/lib/locale";
import { listWindowSize } from "../../shared/lib/listWindow";
import type { SessionSummary } from "../../features/sessions/data/sessionStore";
import {
  compareSessionSummaries,
  filterSessionsByArchive,
  filterSessionsByQuery,
} from "../../features/sessions/data/sessionHistory";
import {
  filterSessionsByHarness,
  filterSessionsByStatus,
  filterSessionsByTime,
  type SessionSidebarFilters,
} from "../../features/sessions/model/sessionFilters";
import {
  buildSessionList,
  sessionListNavigationIds,
  ungroupedSessions,
  type SessionFolder,
} from "../../features/sessions/model/sessionFolders";
import { sessionAgeLabel } from "./sessionAge";

type ReminderGroup = {
  sessionIds: string[];
  collapsed: boolean;
};

type Options = {
  listedVisibleSessions: SessionSummary[];
  sessionFolders: SessionFolder[];
  sessionListLimit: number;
  activeListedSessionId: string | undefined;
  pinnedSessionsCollapsed: boolean;
  reminderIds: ReadonlySet<string>;
  reminderGroup: ReminderGroup;
  inset: boolean;
  now: number;
  searchNarrowed: boolean;
  t: Translate;
};

/**
 * Builds the sidebar's session list: folders and pinned reminders above the
 * ungrouped rows, only a page of which mounts at a time. The inset list also
 * labels loose sessions by age and keeps them in one run per label.
 */
export function buildSidebarSessionList({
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
}: Options) {
  const ungroupedVisible = ungroupedSessions(
    listedVisibleSessions,
    sessionFolders,
  ).filter((session) => !reminderIds.has(session.id));
  const activeUngroupedIndex = ungroupedVisible.findIndex(
    (session) => session.id === activeListedSessionId,
  );
  const shownUngroupedCount = listWindowSize(
    ungroupedVisible.length,
    sessionListLimit,
    activeUngroupedIndex,
  );
  const shownUngrouped = ungroupedVisible.slice(0, shownUngroupedCount);
  const fullSessionListEntries = buildSessionList(
    listedVisibleSessions,
    sessionFolders,
    ungroupedVisible,
    pinnedSessionsCollapsed,
    reminderGroup,
  );
  const sessionListEntries = buildSessionList(
    listedVisibleSessions,
    sessionFolders,
    shownUngrouped,
    pinnedSessionsCollapsed,
    reminderGroup,
  );
  const firstLooseSessionIndex = sessionListEntries.findIndex(
    (entry) => entry.kind === "session",
  );
  // Reminders, folders and Pinned come first, under one label.
  const firstGroupIndex = sessionListEntries.findIndex(
    (entry) => entry.kind !== "session",
  );
  const groupFollows = (index: number) => {
    const next = sessionListEntries[index + 1];
    return !!next && next.kind !== "session";
  };
  // The inset list heads its loose sessions by when they were last active,
  // the order they are sorted in, so each label starts one unbroken run.
  const looseSessionLabels = new Map<number, string>();
  if (inset) {
    let previous: string | undefined;
    sessionListEntries.forEach((entry, index) => {
      if (entry.kind !== "session") return;
      const label = sessionAgeLabel(entry.session.updatedAt, now, t);
      if (label !== previous) looseSessionLabels.set(index, label);
      previous = label;
    });
  }
  const sessionNavigationIds = sessionListNavigationIds(
    fullSessionListEntries,
    searchNarrowed,
  );
  const hasMoreSessions = shownUngroupedCount < ungroupedVisible.length;

  return {
    ungroupedVisible,
    shownUngrouped,
    shownUngroupedCount,
    fullSessionListEntries,
    sessionListEntries,
    firstLooseSessionIndex,
    firstGroupIndex,
    groupFollows,
    looseSessionLabels,
    sessionNavigationIds,
    hasMoreSessions,
  };
}

type FilterOptions = {
  listedSessions: SessionSummary[];
  filters: SessionSidebarFilters;
  query: string;
  now: number;
  busySessionIds: Set<string>;
  approvalSessionIds: Set<string>;
  unseenFinishedIds: Set<string>;
  t: Translate;
};

/**
 * Applies the sidebar filters in their display order and sorts the result.
 * Returns a new array: filtering may pass the input through unchanged, and
 * sorting it in place would mutate the project's session list.
 */
export function filterSidebarSessions({
  listedSessions,
  filters,
  query,
  now,
  busySessionIds,
  approvalSessionIds,
  unseenFinishedIds,
  t,
}: FilterOptions): SessionSummary[] {
  const filtered = filterSessionsByQuery(
    filterSessionsByStatus(
      filterSessionsByTime(
        filterSessionsByHarness(
          filterSessionsByArchive(listedSessions, filters.showArchived),
          filters.hiddenHarnesses,
        ),
        filters.time,
        now,
      ),
      filters.status,
      busySessionIds,
      approvalSessionIds,
      unseenFinishedIds,
    ),
    query,
    t,
  );
  return [...filtered].sort(compareSessionSummaries);
}
