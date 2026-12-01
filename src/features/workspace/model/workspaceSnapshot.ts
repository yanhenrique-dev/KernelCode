/**
 * Public entry point for the workspace snapshot model. Snapshot types,
 * capture, sanitizing and restore live in the focused modules beside this
 * file; this facade preserves the single import path callers already use.
 */
export type {
  WorkspaceSessionStub,
  WorkspaceSnapshot,
} from "./workspaceSnapshotTypes";

export { collectWorkspaceSnapshot } from "./workspaceSnapshotCapture";

export {
  hydrateWorkspaceSnapshot,
  parseWorkspaceSnapshot,
  workspaceSnapshotKey,
} from "./workspaceSnapshotSerialization";
