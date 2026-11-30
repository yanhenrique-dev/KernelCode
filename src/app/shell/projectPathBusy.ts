import { sameProjectPath } from "../../features/projects/model/recents";

/** Whether any busy project path denotes the given project. */
export function projectPathBusy(
  paths: Iterable<string> | undefined,
  cwd: string,
): boolean {
  if (!paths) return false;
  for (const path of paths) {
    if (sameProjectPath(path, cwd)) return true;
  }
  return false;
}
