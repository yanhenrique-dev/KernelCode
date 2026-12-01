/**
 * Filesystem and Git bridge. This facade keeps the public surface stable while
 * the implementation lives in focused modules: `fs.core` (shared shapes and
 * remote routing), `fs.files` (listings, path operations, content and media)
 * and `fs.git` (repository reads, mutations and change events).
 */

export { REMOTE_PATH_PREFIX } from "../../shared/lib/remotePaths";

/** Last path segment, or `/` for the filesystem root. */
export { basename } from "../../shared/lib/paths";
export { invokeWorkspace, setRemoteCommandRunner } from "./fs.core";
export type {
  DiscoveredSkill,
  ExternalEditor,
  FileMtime,
  FsEntry,
  GeneratedImageAsset,
  GitBranchInfo,
  GitBranches,
  GitChangedFile,
  GitDiffIndex,
  GitDiffStats,
  GitFileDiff,
  GitFileDiffKind,
  GitFileLocation,
  GitHistory,
  GitHistoryCommit,
  GitHistoryRef,
  GitPr,
  GitRangeContext,
  GitStagedContext,
  ProjectFile,
  ProjectLocation,
} from "./fs.core";
export * from "./fs.files";
export * from "./fs.git";
