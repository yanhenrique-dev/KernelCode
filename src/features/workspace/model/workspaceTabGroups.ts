/**
 * Workspace tab groups facade: the queries that decide a tab's project and
 * working copy, closing rules, and the session/tab pane moves. The work lives
 * in the focused modules beside this file; this entry point keeps every
 * caller's import unchanged.
 */

export {
  filterTabsForProject,
  findOpenSessionTab,
  findTabForProject,
  focusedWorkspaceTabCwd,
  tabInWorktree,
  workspaceTabCwd,
  workspaceTabProject,
  workspaceTabWorktree,
} from "./workspaceTabGroupsLookup";

export type {
  WorkspaceTabClosePlan,
  WorkspaceTabCloseScope,
} from "./workspaceTabGroupsClose";

export {
  planWorkspaceTabClose,
  removeSessionsFromTabs,
} from "./workspaceTabGroupsClose";

export {
  applyPlaceSessionOnPane,
  openAddToChatSessionPane,
  switchSessionInTab,
} from "./workspaceTabGroupsSessionPanes";

export {
  applyDetachPaneToTab,
  applyPlaceTabOnPane,
  replaceGroupInTabOrder,
} from "./workspaceTabGroupsTabPlacement";
