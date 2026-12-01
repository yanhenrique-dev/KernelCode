import type { Tab } from "./titleTab";
import { tabGroupColor } from "./tabGroupsColors";
import {
  canJoinTabGroup,
  sharedGroupProject,
  withGroup,
  type GroupedTab,
  type TabProjectLookup,
} from "./tabGroupsMembership";

export type TabGroupSegment =
  | { kind: "single"; tab: Tab; index: number }
  | {
      kind: "group";
      project: string;
      tabs: Tab[];
      startIndex: number;
      color: string;
      key: string;
    };

export function segmentTabs(tabs: Tab[]): TabGroupSegment[] {
  const segments: TabGroupSegment[] = [];
  let i = 0;

  while (i < tabs.length) {
    const tab = tabs[i];
    const groupId = tab.groupId?.trim();
    if (!groupId) {
      segments.push({ kind: "single", tab, index: i });
      i += 1;
      continue;
    }

    let j = i + 1;
    while (j < tabs.length && tabs[j].groupId === groupId) j += 1;
    const run = tabs.slice(i, j);
    segments.push({
      kind: "group",
      project: sharedGroupProject(run) ?? "",
      tabs: run,
      startIndex: i,
      color: tabGroupColor(groupId),
      key: groupId,
    });
    i = j;
  }

  return segments;
}

/** Move a whole segment (group or single tab) to a new position. */
export function reorderTabSegments(
  tabs: Tab[],
  fromSegmentIndex: number,
  toSegmentIndex: number,
): string[] | null {
  const segments = segmentTabs(tabs);
  if (
    fromSegmentIndex < 0 ||
    toSegmentIndex < 0 ||
    fromSegmentIndex >= segments.length ||
    toSegmentIndex >= segments.length
  ) {
    return null;
  }
  if (fromSegmentIndex === toSegmentIndex) {
    return tabs.map((tab) => tab.id);
  }

  const nextSegments = segments.slice();
  const [moved] = nextSegments.splice(fromSegmentIndex, 1);
  nextSegments.splice(toSegmentIndex, 0, moved);

  return nextSegments.flatMap((segment) =>
    segment.kind === "group"
      ? segment.tabs.map((tab) => tab.id)
      : [segment.tab.id],
  );
}

export function permutationOf<T extends GroupedTab>(
  tabs: T[],
  orderedIds: string[],
): T[] | null {
  if (orderedIds.length !== tabs.length) return null;
  const byId = new Map(tabs.map((tab) => [tab.id, tab]));
  const ordered: T[] = [];
  for (const id of orderedIds) {
    const tab = byId.get(id);
    if (!tab) return null;
    ordered.push(tab);
  }
  return ordered;
}

/** Push a tab that landed inside a group it cannot join back out of the run. */
function slideOutOfGroup<T extends GroupedTab>(
  tabs: T[],
  ordered: T[],
  movedIndex: number,
  groupId: string,
): T[] {
  let start = movedIndex;
  while (start > 0 && ordered[start - 1].groupId === groupId) start -= 1;
  let end = movedIndex;
  while (end < ordered.length - 1 && ordered[end + 1].groupId === groupId) {
    end += 1;
  }

  const moved = ordered[movedIndex];
  const fromLeft =
    tabs.findIndex((tab) => tab.id === moved.id) <
    tabs.findIndex((tab) => tab.id === ordered[start].id);

  const next = ordered.slice();
  next.splice(movedIndex, 1);
  next.splice(fromLeft ? end : start, 0, withGroup(moved, undefined));
  return next;
}

/** Reorder tabs, joining a drop in the middle of a group and leaving when dragged out. */
export function applyGroupedReorder<T extends GroupedTab>(
  tabs: T[],
  orderedIds: string[],
  movedId: string,
  projectOf?: TabProjectLookup,
): T[] | null {
  const ordered = permutationOf(tabs, orderedIds);
  if (!ordered) return null;

  const movedIndex = ordered.findIndex((tab) => tab.id === movedId);
  if (movedIndex < 0) return ordered;

  const moved = ordered[movedIndex];
  const prev = ordered[movedIndex - 1];
  const next = ordered[movedIndex + 1];
  const prevGroup = prev?.groupId;
  const nextGroup = next?.groupId;

  let groupId = moved.groupId;
  if (prevGroup && prevGroup === nextGroup) {
    // A drop inside a run joins it, unless the group belongs to another
    // project — then the tab slides past the group instead of splitting it.
    if (!canJoinTabGroup(tabs, movedId, prevGroup, projectOf)) {
      return slideOutOfGroup(tabs, ordered, movedIndex, prevGroup);
    }
    groupId = prevGroup;
  } else if (
    groupId &&
    (prev?.groupId === groupId || next?.groupId === groupId)
  ) {
    // Keep membership when sliding along the edge of the same group.
  } else {
    groupId = undefined;
  }

  return ordered.map((tab) =>
    tab.id === movedId ? withGroup(tab, groupId) : tab,
  );
}
