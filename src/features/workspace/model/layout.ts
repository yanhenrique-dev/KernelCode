/**
 * Pure split-tree and workspace-tab model. The work lives in the focused
 * modules beside this file; this facade preserves the single entry point
 * every caller already imports.
 *
 * Same-direction splits share a group so new panes divide space equally
 * until the user drags a sash. Panes can be dragged onto another pane's
 * edge: same-axis siblings reorder, a perpendicular edge nests a new split,
 * and a drop in another group relocates the leaf there. Session cards from
 * the sidebar use the same edges to open or move a chat into that pane.
 * cmd-d splits right, shift-cmd-d splits down, cmd-opt-arrows move focus to
 * the adjacent pane.
 */
export type {
  AgentTabSource,
  CommitTabSource,
  EditorPane,
  FilePaneTab,
  FocusDir,
  LayoutNode,
  PlanTabSource,
  SessionChangesSource,
  SplitDir,
  SurfaceKind,
  WorkspaceTab,
} from "./workspaceLayoutTypes";

export {
  editorTabKey,
  findSurfacePane,
  focusedFileTab,
  isAgentTab,
  isChangesTab,
  isCommitTab,
  isFilesystemTab,
  isPlanTab,
  isPreviewableTab,
  isReleaseNotesTab,
  isReviewTab,
  isSessionChangesTab,
  isTerminalTab,
  isVirtualDocumentTab,
  previewWorkspaceFile,
  surfacePanes,
  updateTerminalTab,
  withSurfacePanes,
} from "./workspaceLayoutPanes";

export {
  closeLeaf,
  closeSurfacePanes,
  firstLeafId,
  leaf,
  leafIds,
  openSessionIds,
  removePane,
  replaceLeafId,
  setSplitRatio,
  siblingLeafId,
  splitPane,
  splitSizesAtBoundary,
} from "./workspaceLayoutTree";

export {
  newAgentTab,
  newChangesTab,
  newCommitTab,
  newEditorPane,
  newEditorWorkspaceTab,
  newFileTab,
  newPlanTab,
  newReleaseNotesWorkspaceTab,
  newSessionChangesTab,
  newTab,
  newTerminalFile,
  newTerminalWorkspaceTab,
  nextTerminalTitle,
  nextTerminalTitleFromFiles,
  resetTabToSession,
} from "./workspaceLayoutFactories";

export { type OpenEditorTabOptions } from "./workspaceLayoutOpen";

export {
  openChangesTab,
  openCommitTab,
  openEditorTab,
  openSessionChangesTab,
  pinEditorFile,
} from "./workspaceLayoutOpen";

export {
  isolateTerminalPanes,
  openTerminalTab,
} from "./workspaceLayoutTerminal";

export {
  dropOpenFiles,
  filesInWorkspaceTabs,
  openWorkspaceFile,
} from "./workspaceLayoutFiles";

export type {
  LayoutLeaf,
  LayoutRect,
  LayoutSash,
} from "./workspaceLayoutGeometry";

export {
  layoutLeaves,
  layoutSashes,
  neighborLeafId,
} from "./workspaceLayoutGeometry";

export type { PaneEdge, PanePlace } from "./workspaceLayoutDrag";

export {
  movePane,
  paneEdgeFromPoint,
  placeLayout,
  placePane,
  replacePaneWithLayout,
} from "./workspaceLayoutDrag";
