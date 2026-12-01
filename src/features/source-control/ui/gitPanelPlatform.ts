// One bridge seam for the Changes panel family. The architecture ratchet
// counts `ui/` -> `platform/tauri/` edges, so the split components share this
// module instead of each opening a new edge of their own.
export {
  basename,
  gitCommit,
  gitDiffIndex,
  gitDiscardAll,
  gitDiscardFile,
  gitHeadMessage,
  gitPrCreate,
  gitPull,
  gitPush,
  gitRangeContext,
  gitStageAll,
  gitStageFile,
  gitSync,
  gitUnstageAll,
  gitUnstageFile,
  notifyGitChanged,
  subscribeGitChanged,
  type GitChangedFile,
  type GitDiffIndex,
  type GitFileDiffKind,
  type GitHistoryCommit,
  type GitPr,
} from "../../../platform/tauri/fs";
export { openUrl } from "../../../platform/tauri/opener";
export { MOD } from "../../../platform/tauri/platform";
