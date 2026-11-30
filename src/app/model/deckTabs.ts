import {
  isRemoteProjectPath,
  sameProjectPath,
} from "../../features/projects/model/recents";
import type { Session } from "../../features/sessions/model/session";
import { leafIds, type WorkspaceTab } from "../../features/workspace/model/layout";
import {
  filterTabsForProject,
  workspaceTabCwd,
} from "../../features/workspace/model/workspaceTabGroups";
import { pathKey } from "../../shared/lib/paths";

type TabWorkspace = (
  tab: WorkspaceTab,
  sessions: readonly Session[],
) => string | null | undefined;

export type WorktreeTabStats = Map<string, { tabs: number; busy: boolean }>;

/** How many tabs each worktree of the sidebar's project holds, and whether
 * any of them has a busy session. */
export function collectWorktreeTabStats({
  tabs,
  sessions,
  sidebarCwd,
  tabWorkspace,
}: {
  tabs: WorkspaceTab[];
  sessions: Session[];
  sidebarCwd: string;
  tabWorkspace: TabWorkspace;
}): WorktreeTabStats {
  const stats: WorktreeTabStats = new Map();
  if (!sidebarCwd || sidebarCwd === "~" || isRemoteProjectPath(sidebarCwd)) {
    return stats;
  }
  for (const tab of filterTabsForProject(tabs, sessions, sidebarCwd)) {
    const workspace = tabWorkspace(tab, sessions) ?? sidebarCwd;
    const key = pathKey(workspace);
    const entry = stats.get(key) ?? { tabs: 0, busy: false };
    entry.tabs += 1;
    entry.busy ||= leafIds(tab.layout).some(
      (id) => sessions.find((session) => session.id === id)?.busy,
    );
    stats.set(key, entry);
  }
  return stats;
}

/** Tabs the deck shows: the projectless active tab alone, or the active
 * project's worktree tabs plus the active tab even when it lives elsewhere. */
export function selectDeckProjectTabs({
  tabs,
  sessions,
  activeTabId,
  projectCwd,
  projectWorktreePath,
  tabWorkspace,
}: {
  tabs: WorkspaceTab[];
  sessions: Session[];
  activeTabId: string;
  projectCwd: string;
  projectWorktreePath: string | undefined;
  tabWorkspace: TabWorkspace;
}): WorkspaceTab[] {
  const active = tabs.find((tab) => tab.id === activeTabId);
  if (active && !workspaceTabCwd(active, sessions)) return [active];

  const worktree = projectWorktreePath ?? projectCwd;
  return filterTabsForProject(tabs, sessions, projectCwd).filter((tab) => {
    if (tab.id === activeTabId) return true;
    const workspace = tabWorkspace(tab, sessions);
    return !workspace || sameProjectPath(workspace, worktree);
  });
}
