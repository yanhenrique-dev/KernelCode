/**
 * The FileTree's Tauri surface. `ui/` imports this module so splitting the
 * tree into hooks does not multiply `ui -> platform/tauri` edges.
 */
export { MOD, SHIFT } from "../../../platform/tauri/platform";
export { getCurrentWebview } from "../../../platform/tauri/webview";
export {
  basename,
  clipboardFilePaths,
  copyPath,
  createPath,
  deletePath,
  movePath,
  notifyGitChanged,
  renamePath,
  revealPath,
  type FsEntry,
} from "../../../platform/tauri/fs";
