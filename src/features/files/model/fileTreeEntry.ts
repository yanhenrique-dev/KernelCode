import { parentPath } from "../../../shared/lib/paths";
import { peekDir } from "./fileTree";

/** Whether the tree's cached view still considers `path` a folder. */
export function isDirAt(cwd: string, path: string): boolean {
  if (path === cwd) return true;
  return (
    peekDir(parentPath(path))?.find((entry) => entry.path === path)?.isDir ??
    peekDir(path) != null
  );
}
