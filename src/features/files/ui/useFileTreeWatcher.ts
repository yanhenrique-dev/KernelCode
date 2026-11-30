import { useEffect, useState, type RefObject } from "react";
import type { FsEntry } from "../../../platform/tauri/fs";
import { notifyGitChanged } from "../../../platform/tauri/fs";
import { REMOTE_PATH_PREFIX } from "../../../shared/lib/remotePaths";
import { nudgeWatchedFiles } from "../model/fileWatch";
import {
  createParentOf,
  listCachedDir,
  notifyDirsChanged,
  peekDir,
  subscribeDirsChanged,
} from "../model/fileTree";
import {
  addFsWatchDir,
  onFsChanged,
  startFsWatcher,
  stopFsWatcher,
} from "../data/fsWatcher";
import { getCurrentWebview } from "../../../platform/tauri/webview";

const REMOTE_POLL_MS = 5_000;

type Options = {
  cwd: string;
  expanded: Set<string>;
  rootRef: RefObject<HTMLDivElement | null>;
  dropFilesRef: RefObject<
    ((paths: string[], targetPath: string) => void) | null
  >;
};

/** Watches the root and expanded folders; caches the root listing. */
export function useFileTreeWatcher({
  cwd,
  expanded,
  rootRef,
  dropFilesRef,
}: Options) {
  const [children, setChildren] = useState<FsEntry[] | null>(() =>
    peekDir(cwd),
  );
  const [error, setError] = useState<string | null>(null);
  const [dragOverPath, setDragOverPath] = useState<string | null>(null);
  const [epoch, setEpoch] = useState(0);

  useEffect(() => {
    const treePathAt = (x: number, y: number): string | null => {
      const root = rootRef.current;
      if (!root) return null;
      const el = document.elementFromPoint(x, y);
      if (!el || !root.contains(el)) return null;
      return el.closest<HTMLElement>("[role='treeitem']")?.title ?? cwd;
    };

    let cancelled = false;
    let unlisten: (() => void) | undefined;
    void getCurrentWebview()
      .onDragDropEvent((event) => {
        if (event.payload.type === "leave") {
          setDragOverPath(null);
          return;
        }
        const { x, y } = event.payload.position;
        const target = treePathAt(x, y);
        if (event.payload.type !== "drop") {
          setDragOverPath(target ? createParentOf(cwd, target) : null);
          return;
        }
        setDragOverPath(null);
        if (target) void dropFilesRef.current?.(event.payload.paths, target);
      })
      .then((fn) => {
        if (cancelled) fn();
        else unlisten = fn;
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [cwd, rootRef, dropFilesRef]);

  useEffect(() => {
    const unsub = subscribeDirsChanged(() => setEpoch((n) => n + 1));
    // Out-of-app writes: the OS watcher's payload is one burst per window.
    let unlistenFs: (() => void) | undefined;
    void onFsChanged(() => {
      notifyDirsChanged();
      notifyGitChanged();
      nudgeWatchedFiles();
    })
      .then((unlisten) => {
        if (typeof unlisten === "function") unlistenFs = unlisten;
      })
      .catch(() => undefined);
    const onResume = () => {
      if (!document.hidden) notifyDirsChanged();
    };
    window.addEventListener("focus", onResume);
    document.addEventListener("visibilitychange", onResume);
    return () => {
      unsub();
      unlistenFs?.();
      window.removeEventListener("focus", onResume);
      document.removeEventListener("visibilitychange", onResume);
    };
  }, []);

  useEffect(() => {
    // The explorer's own project: follow the root, .git and expanded branches.
    // Stop the previous project's watcher when the explorer moves, otherwise it
    // keeps firing events for a project no pane is showing.
    if (cwd.startsWith(REMOTE_PATH_PREFIX)) return;
    void startFsWatcher([cwd]).catch(() => undefined);
    return () => {
      void stopFsWatcher(cwd).catch(() => undefined);
    };
  }, [cwd]);

  useEffect(() => {
    if (cwd.startsWith(REMOTE_PATH_PREFIX)) return;
    for (const dir of expanded) void addFsWatchDir(cwd, dir).catch(() => undefined);
  }, [cwd, expanded]);

  useEffect(() => {
    if (!cwd.startsWith(REMOTE_PATH_PREFIX)) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) notifyDirsChanged();
    }, REMOTE_POLL_MS);
    return () => window.clearInterval(timer);
  }, [cwd]);

  useEffect(() => {
    const hit = peekDir(cwd);
    if (hit) {
      setChildren(hit);
      setError(null);
      return;
    }
    let cancelled = false;
    setChildren(null);
    setError(null);
    void listCachedDir(cwd)
      .then((entries) => {
        if (!cancelled) setChildren(entries);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : String(err));
          setChildren([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [cwd, epoch]);

  const bumpEpoch = () => setEpoch((n) => n + 1);

  return { children, error, dragOverPath, epoch, bumpEpoch };
}
