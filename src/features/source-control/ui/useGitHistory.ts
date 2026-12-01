import { useCallback, useEffect, useRef, useState } from "react";
import {
  gitHistory,
  subscribeGitChanged,
  type GitHistoryCommit,
} from "../../../platform/tauri/fs";

const historyByCwd = new Map<string, GitHistoryCommit[]>();

export function useGitHistory(cwd: string, enabled: boolean) {
  const [commits, setCommits] = useState<GitHistoryCommit[]>(
    () => historyByCwd.get(cwd) ?? [],
  );
  const commitsRef = useRef(commits);
  commitsRef.current = commits;
  const request = useRef(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!enabled || !cwd || cwd === "~") return;
    const id = ++request.current;
    setLoading(true);
    setError(null);
    try {
      const next = await gitHistory(cwd);
      if (id !== request.current) return;
      if (!sameHistory(commitsRef.current, next.commits)) {
        historyByCwd.set(cwd, next.commits);
        commitsRef.current = next.commits;
        setCommits(next.commits);
      }
    } catch (reason) {
      if (id === request.current)
        setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, [cwd, enabled]);

  useEffect(() => {
    setError(null);
    setLoading(false);
    if (!enabled || !cwd || cwd === "~") {
      commitsRef.current = [];
      setCommits([]);
      return;
    }
    const cached = historyByCwd.get(cwd) ?? [];
    commitsRef.current = cached;
    setCommits(cached);
    void load();
    const onResume = () => {
      if (!document.hidden) void load();
    };
    const onGitChanged = () => {
      void load();
    };
    window.addEventListener("focus", onResume);
    document.addEventListener("visibilitychange", onResume);
    const unsub = subscribeGitChanged(onGitChanged);
    const requestId = request;
    return () => {
      requestId.current++;
      window.removeEventListener("focus", onResume);
      document.removeEventListener("visibilitychange", onResume);
      unsub();
    };
  }, [cwd, enabled, load]);

  return { commits, loading, error, refresh: load };
}

function sameHistory(
  prev: GitHistoryCommit[],
  next: GitHistoryCommit[],
): boolean {
  if (prev.length !== next.length) return false;
  return prev.every((commit, i) => {
    const other = next[i];
    return (
      other &&
      commit.sha === other.sha &&
      commit.subject === other.subject &&
      commit.author === other.author &&
      commit.timestamp === other.timestamp &&
      commit.head === other.head &&
      commit.refs.length === other.refs.length &&
      commit.refs.every(
        (ref, j) =>
          other.refs[j]?.name === ref.name && other.refs[j]?.kind === ref.kind,
      )
    );
  });
}
