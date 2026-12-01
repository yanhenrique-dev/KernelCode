import {
  firstLeafId,
  leafIds,
  removePane,
  type LayoutNode,
  type WorkspaceTab,
} from "./layout";
import { sameProjectPath } from "../../projects/model/recents";
import { type Session } from "../../sessions/model/session";
import { workspaceTabCwd } from "./workspaceTabGroupsLookup";

/**
 * Closing decisions: which tab becomes active after a close, and how a
 * removed project's sessions leave mixed tabs without orphaning a leaf.
 */

export type WorkspaceTabCloseScope = "project" | "workspace";

export type WorkspaceTabClosePlan =
  { action: "keep" } | { action: "close"; nextActiveTabId?: string };

/**
 * Remove specific sessions from split tabs without discarding the tab.
 *
 * Project deletion used to filter whole tabs by their focused session, so a
 * mixed-project split either closed the other project's panes or kept an
 * orphan leaf pointing at a deleted session. Living panes keep their place;
 * only the removed leaves collapse, and focus moves to a surviving pane.
 */
export function removeSessionsFromTabs(
  tabs: WorkspaceTab[],
  removedSessionIds: ReadonlySet<string>,
): WorkspaceTab[] {
  return tabs.flatMap((tab) => {
    const removed = leafIds(tab.layout).filter((id) =>
      removedSessionIds.has(id),
    );
    if (removed.length === 0) return [tab];
    let layout: LayoutNode | null = tab.layout;
    for (const id of removed) {
      if (!layout) break;
      layout = removePane(layout, id);
    }
    if (!layout) return [];
    const focusRemoved = removedSessionIds.has(tab.focusedId);
    return [
      {
        ...tab,
        layout,
        focusedId: focusRemoved ? firstLeafId(layout) : tab.focusedId,
        ...(focusRemoved ? { diffFocused: false } : {}),
      },
    ];
  });
}

export function planWorkspaceTabClose({
  tabs,
  sessions,
  closingTabId,
  scope,
  worktreeOf,
}: {
  tabs: WorkspaceTab[];
  sessions: Session[];
  closingTabId: string;
  scope: WorkspaceTabCloseScope;
  /** When given, the next tab also has to share the closing tab's worktree,
   * so closing a tab never leaves the worktree on screen. */
  worktreeOf?: (tab: WorkspaceTab) => string | null;
}): WorkspaceTabClosePlan {
  const closingIndex = tabs.findIndex((tab) => tab.id === closingTabId);
  if (closingIndex < 0) return { action: "keep" };

  const remaining = tabs.filter((tab) => tab.id !== closingTabId);
  if (remaining.length === 0) return { action: "keep" };

  const globalTarget = remaining[Math.max(0, closingIndex - 1)] ?? remaining[0];
  if (scope === "workspace") {
    return { action: "close", nextActiveTabId: globalTarget?.id };
  }

  const closingCwd = workspaceTabCwd(tabs[closingIndex], sessions);
  if (!closingCwd) {
    return { action: "close", nextActiveTabId: globalTarget?.id };
  }
  const closingWorktree = worktreeOf?.(tabs[closingIndex]) ?? null;
  const sameScope = (tab: WorkspaceTab) => {
    const cwd = workspaceTabCwd(tab, sessions);
    if (!cwd || !sameProjectPath(cwd, closingCwd)) return false;
    const worktree = closingWorktree && worktreeOf?.(tab);
    return !worktree || sameProjectPath(worktree, closingWorktree);
  };

  for (let index = closingIndex - 1; index >= 0; index -= 1) {
    if (sameScope(tabs[index])) {
      return { action: "close", nextActiveTabId: tabs[index].id };
    }
  }

  for (let index = closingIndex + 1; index < tabs.length; index += 1) {
    if (sameScope(tabs[index])) {
      return { action: "close", nextActiveTabId: tabs[index].id };
    }
  }

  // Deck mode is one project (and worktree) at a time. Closing the last tab
  // there must not jump to another one's tab; the caller keeps this one.
  return { action: "keep" };
}
