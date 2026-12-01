import { useCallback, useEffect, useRef, useState } from "react";
import { invalidateWatchedFiles } from "../../files/model/fileWatch";
import { applyProjectDiffStats } from "../hooks/useProjectDiffStats";
import {
  gitDiffIndex,
  notifyGitChanged,
  subscribeGitChanged,
  type GitDiffIndex,
} from "./gitPanelPlatform";

const GIT_POLL_MS = 2000;

const indexByCwd = new Map<string, GitDiffIndex>();

export function useDiffIndex(
  cwd: string,
  enabled: boolean,
): {
  index: GitDiffIndex | null;
  reload: () => void;
  error: string | null;
} {
  const [error, setError] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState(() => ({
    cwd,
    index: cachedIndex(cwd),
  }));
  // The first render of a switch must already belong to the new checkout.
  // Waiting for an effect can expose the old checkout's files and actions.
  const index = snapshot.cwd === cwd ? snapshot.index : cachedIndex(cwd);
  const [nonce, setNonce] = useState(0);
  const reload = useCallback(() => setNonce((value) => value + 1), []);
  const indexRef = useRef(index);
  indexRef.current = index;

  useEffect(() => {
    if (!enabled || !cwd || cwd === "~") {
      return;
    }
    const cached = cachedIndex(cwd);
    indexRef.current = cached;
    setSnapshot({ cwd, index: cached });
    let cancelled = false;
    let inFlight = false;
    let pending = false;
    let publishing = false;

    const load = async () => {
      if (inFlight) {
        pending = true;
        return;
      }
      if (document.hidden && nonce === 0) return;
      inFlight = true;
      try {
        const next = await gitDiffIndex(cwd);
        if (cancelled) return;
        setError(null);
        rememberIndex(cwd, next);
        const prev = indexRef.current;
        if (sameIndex(prev, next)) return;
        indexRef.current = next;
        setSnapshot({ cwd, index: next });
        applyProjectDiffStats(cwd, {
          files: next.files.length,
          additions: next.additions,
          deletions: next.deletions,
        });
        if (prev) {
          const paths = changedFilePaths(prev, next);
          invalidateWatchedFiles(paths);
          // Our own publication is not a new disk change requiring a second
          // index immediately after the one we just read.
          publishing = true;
          try {
            notifyGitChanged({ invalidatePending: false });
          } finally {
            publishing = false;
          }
        }
      } catch (cause: unknown) {
        // A slow/unavailable checkout keeps its last useful snapshot, but an
        // empty panel must say why it is empty instead of loading forever.
        if (!cancelled) {
          setError(cause instanceof Error ? cause.message : String(cause));
        }
      } finally {
        inFlight = false;
        if (pending && !cancelled) {
          pending = false;
          void load();
        }
      }
    };

    void load();
    const onResume = () => {
      if (!publishing && !document.hidden) void load();
    };
    const timer = window.setInterval(onResume, GIT_POLL_MS);
    window.addEventListener("focus", onResume);
    document.addEventListener("visibilitychange", onResume);
    const unsubGit = subscribeGitChanged(onResume);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", onResume);
      document.removeEventListener("visibilitychange", onResume);
      unsubGit();
    };
  }, [cwd, enabled, nonce]);

  return { index, reload, error };
}

/** The last Git status read for a checkout, shared so other views open on it. */
export function cachedIndex(cwd: string | undefined): GitDiffIndex | null {
  if (!cwd || cwd === "~") return null;
  const index = indexByCwd.get(cwd);
  if (!index) return null;
  indexByCwd.delete(cwd);
  indexByCwd.set(cwd, index);
  return index;
}

function changedFilePaths(prev: GitDiffIndex, next: GitDiffIndex): string[] {
  const paths: string[] = [];
  const seen = new Set<string>();
  const previous = new Map(prev.files.map((file) => [file.relative, file]));
  const current = new Set(next.files.map((file) => file.relative));
  for (const file of next.files) {
    const before = previous.get(file.relative);
    if (
      !before ||
      before.status !== file.status ||
      before.additions !== file.additions ||
      before.deletions !== file.deletions ||
      before.staged !== file.staged ||
      before.unstaged !== file.unstaged
    ) {
      paths.push(file.path);
      seen.add(file.path);
    }
  }
  for (const file of prev.files) {
    if (!current.has(file.relative) && !seen.has(file.path)) {
      paths.push(file.path);
    }
  }
  return paths;
}

export function rememberIndex(cwd: string, index: GitDiffIndex | null) {
  indexByCwd.delete(cwd);
  if (!index) return;
  indexByCwd.set(cwd, index);
  // Small checkout snapshots make revisits immediate without retaining every
  // worktree ever visited. Very large indexes need their own file budget.
  let files = 0;
  for (const value of indexByCwd.values()) files += value.files.length;
  for (const [path, value] of indexByCwd) {
    if (indexByCwd.size <= 24 && files <= 20_000) break;
    indexByCwd.delete(path);
    files -= value.files.length;
  }
}

export function sameIndex(prev: GitDiffIndex | null, next: GitDiffIndex): boolean {
  if (!prev) return false;
  if (
    prev.branch !== next.branch ||
    prev.head !== next.head ||
    prev.additions !== next.additions ||
    prev.deletions !== next.deletions ||
    prev.files.length !== next.files.length ||
    prev.remote !== next.remote ||
    prev.upstream !== next.upstream ||
    prev.defaultBranch !== next.defaultBranch ||
    prev.ahead !== next.ahead ||
    prev.behind !== next.behind ||
    prev.aheadOfDefault !== next.aheadOfDefault ||
    prev.headPushed !== next.headPushed
  ) {
    return false;
  }
  return prev.files.every((file, i) => {
    const other = next.files[i];
    return (
      other &&
      file.relative === other.relative &&
      file.status === other.status &&
      file.additions === other.additions &&
      file.deletions === other.deletions &&
      file.staged === other.staged &&
      file.unstaged === other.unstaged
    );
  });
}
