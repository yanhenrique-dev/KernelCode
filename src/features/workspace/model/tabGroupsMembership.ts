export type GroupedTab = { id: string; groupId?: string };

/**
 * Groups never span projects, so every membership change is checked against the
 * project each tab belongs to. Callers supply the lookup because the project is
 * derived from the tab's session, not stored on the tab.
 */
export type TabProjectLookup = (tabId: string) => string | undefined;

/** An unknown project is a wildcard — nothing to scope against. */
function groupScopeKey(project: string | undefined): string {
  return project?.trim() ?? "";
}

function sameProject(a: string, b: string): boolean {
  return !a || !b || a === b;
}

/** The project a group belongs to, or null when it has none in common. */
export function tabGroupProject<T extends GroupedTab>(
  tabs: T[],
  groupId: string,
  projectOf: TabProjectLookup,
): string | null {
  let project: string | null = null;
  for (const tab of tabs) {
    if (tab.groupId !== groupId) continue;
    const key = groupScopeKey(projectOf(tab.id));
    if (!project) project = key;
    else if (key && project !== key) return null;
  }
  return project;
}

/** Whether a tab may join an existing group. */
export function canJoinTabGroup<T extends GroupedTab>(
  tabs: T[],
  tabId: string,
  groupId: string,
  projectOf?: TabProjectLookup,
): boolean {
  if (!projectOf) return true;
  const project = tabGroupProject(tabs, groupId, projectOf);
  if (project == null) return true;
  return sameProject(project, groupScopeKey(projectOf(tabId)));
}

/** Whether dropping one tab onto another may form or extend a group. */
export function canJoinTabOnto<T extends GroupedTab>(
  tabs: T[],
  draggedId: string,
  targetId: string,
  projectOf?: TabProjectLookup,
): boolean {
  if (draggedId === targetId) return false;
  if (!projectOf) return true;
  const dragged = tabs.find((tab) => tab.id === draggedId);
  const target = tabs.find((tab) => tab.id === targetId);
  if (!dragged || !target) return false;
  if (target.groupId) {
    return canJoinTabGroup(tabs, draggedId, target.groupId, projectOf);
  }
  if (dragged.groupId) {
    return canJoinTabGroup(tabs, targetId, dragged.groupId, projectOf);
  }
  return sameProject(
    groupScopeKey(projectOf(draggedId)),
    groupScopeKey(projectOf(targetId)),
  );
}

export function newTabGroupId(): string {
  return crypto.randomUUID();
}

export function sharedGroupProject(tabs: { project: string }[]): string | null {
  if (tabs.length === 0) return null;
  const first = tabs[0].project.trim();
  if (!first || first === "~") return null;
  return tabs.every((tab) => tab.project.trim() === first) ? first : null;
}

export function withGroup<T extends GroupedTab>(
  tab: T,
  groupId: string | undefined,
): T {
  if (!groupId) {
    if (!tab.groupId) return tab;
    const next = { ...tab };
    delete next.groupId;
    return next;
  }
  if (tab.groupId === groupId) return tab;
  return { ...tab, groupId };
}

export function addTabToGroup<T extends GroupedTab>(
  tabs: T[],
  tabId: string,
  groupId: string,
  projectOf?: TabProjectLookup,
): T[] {
  const tab = tabs.find((entry) => entry.id === tabId);
  if (!tab) return tabs;
  if (!canJoinTabGroup(tabs, tabId, groupId, projectOf)) return tabs;
  const without = tabs.filter((entry) => entry.id !== tabId);
  const lastInGroup = without.reduce(
    (last, entry, index) => (entry.groupId === groupId ? index : last),
    -1,
  );
  const insertAt = lastInGroup >= 0 ? lastInGroup + 1 : without.length;
  const next = without.slice();
  next.splice(insertAt, 0, withGroup(tab, groupId));
  return next;
}

export function addTabsToNewGroup<T extends GroupedTab>(
  tabs: T[],
  tabIds: string[],
  groupId: string,
): T[] {
  const idSet = new Set(tabIds);
  const members = tabs
    .filter((tab) => idSet.has(tab.id))
    .map((tab) => withGroup(tab, groupId));
  if (members.length === 0) return tabs;
  const firstIndex = tabs.findIndex((tab) => idSet.has(tab.id));
  const rest = tabs.filter((tab) => !idSet.has(tab.id));
  rest.splice(Math.max(0, firstIndex), 0, ...members);
  return rest;
}

export function joinTabOnto<T extends GroupedTab>(
  tabs: T[],
  draggedId: string,
  targetId: string,
  createGroupId: () => string = newTabGroupId,
  projectOf?: TabProjectLookup,
): { tabs: T[]; groupId: string; created: boolean } | null {
  if (draggedId === targetId) return null;
  const dragged = tabs.find((tab) => tab.id === draggedId);
  const target = tabs.find((tab) => tab.id === targetId);
  if (!dragged || !target) return null;
  if (!canJoinTabOnto(tabs, draggedId, targetId, projectOf)) return null;

  const created = !target.groupId && !dragged.groupId;
  const groupId = target.groupId ?? dragged.groupId ?? createGroupId();

  const next = tabs.map((tab) => {
    if (tab.id === draggedId) return withGroup(tab, groupId);
    if (!target.groupId && tab.id === targetId) return withGroup(tab, groupId);
    return tab;
  });

  let dest = next.findIndex((tab) => tab.id === targetId);
  while (
    dest + 1 < next.length &&
    next[dest + 1].groupId === groupId &&
    next[dest + 1].id !== draggedId
  ) {
    dest += 1;
  }

  const from = next.findIndex((tab) => tab.id === draggedId);
  const [item] = next.splice(from, 1);
  if (from < dest) dest -= 1;
  next.splice(dest + 1, 0, item);
  return { tabs: next, groupId, created };
}

export function ungroupTabs<T extends GroupedTab>(
  tabs: T[],
  groupId: string,
): T[] {
  return tabs.map((tab) =>
    tab.groupId === groupId ? withGroup(tab, undefined) : tab,
  );
}

export function removeTabFromGroup<T extends GroupedTab>(
  tabs: T[],
  tabId: string,
): T[] {
  return tabs.map((tab) =>
    tab.id === tabId ? withGroup(tab, undefined) : tab,
  );
}

/** New tab inherits the active tab's group and sits beside it. */
export function insertTabBesideActive<T extends GroupedTab>(
  tabs: T[],
  tab: T,
  activeId: string | undefined,
  projectOf?: TabProjectLookup,
): T[] {
  if (!activeId) return [...tabs, tab];
  const activeIndex = tabs.findIndex((entry) => entry.id === activeId);
  if (activeIndex < 0) return [...tabs, tab];
  const active = tabs[activeIndex];
  const inherits =
    !!active.groupId &&
    canJoinTabGroup([...tabs, tab], tab.id, active.groupId, projectOf);
  const incoming = inherits ? withGroup(tab, active.groupId) : tab;
  const next = tabs.slice();
  next.splice(activeIndex + 1, 0, incoming);
  return next;
}

export function insertTabInGroup<T extends GroupedTab>(
  tabs: T[],
  tab: T,
  groupId: string,
): T[] {
  const without = tabs.filter((entry) => entry.id !== tab.id);
  return addTabToGroup([...without, tab], tab.id, groupId);
}
