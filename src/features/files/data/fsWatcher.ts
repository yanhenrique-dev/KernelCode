import { invoke } from "../../../platform/tauri/invoke";
import { listen } from "../../../platform/tauri/events";
import { TAURI_EVENTS } from "../../../shared/lib/tauriEvents";

const FS_CHANGED = TAURI_EVENTS.FS_CHANGED;

export type FsChangedPayload = { readonly cwd: string };

/**
 * Follow a project's .git and its visible tree from the OS: external writes
 * (a shell in a terminal, an agent outside a session, a git CLI) reach the
 * explorer and the git badges without window focus. Background threads can
 * saturate inotify (ENOSPC); false keeps the focus-and-poll behavior.
 */
export function startFsWatcher(projects: readonly string[]): Promise<boolean[]> {
  return invoke<boolean[]>("fs_watch", { projects });
}

/** Follow a branch the tree just expanded (root watcher stays one level). */
export function addFsWatchDir(cwd: string, path: string): Promise<boolean> {
  return invoke<boolean>("fs_watch_add", { cwd, path });
}

export function stopFsWatcher(cwd: string): Promise<void> {
  return invoke<void>("fs_watch_stop", { cwd });
}

/** One payload per burst window, no matter how many files changed. */
export async function onFsChanged(
  callback: (payload: FsChangedPayload) => void,
): Promise<() => void> {
  const unlisten = await listen<FsChangedPayload>(FS_CHANGED, (event) => {
    callback(event.payload);
  });
  return unlisten;
}
