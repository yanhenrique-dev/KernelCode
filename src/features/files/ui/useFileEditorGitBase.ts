import { useEffect, useState } from "react";
import { displayPath } from "../../../shared/lib/paths";
import {
  gitDiffFiles,
  gitFileDiff,
  subscribeGitChanged,
  type GitFileDiffKind,
} from "../../../platform/tauri/fs";
import {
  detectLineEnding,
  normalizeLineBreaks,
  type LineEnding,
} from "../editor/editorDoc";
import { watchFile } from "../model/fileWatch";

export type FileEditorGitBase = {
  path: string;
  original: string;
  kind: GitFileDiffKind;
  lineEnding: LineEnding;
  eolOnly: boolean;
};

type Options = {
  path: string;
  cwd: string;
  showDiff: boolean;
  reloadFromDisk: () => Promise<void>;
};

/**
 * The index baseline behind a review tab. It follows focus, Git events and
 * disk writes, but keeps the last good baseline when a concurrent read fails.
 */
export function useFileEditorGitBase({
  path,
  cwd,
  showDiff,
  reloadFromDisk,
}: Options): FileEditorGitBase | null {
  const [gitBase, setGitBase] = useState<FileEditorGitBase | null>(null);

  useEffect(() => {
    if (!showDiff) {
      setGitBase(null);
      return;
    }
    const relative = displayPath(path, cwd);
    if (!cwd || cwd === "~" || !relative || relative === path) {
      setGitBase(null);
      return;
    }
    let cancelled = false;
    let generation = 0;
    setGitBase(null);

    const load = () => {
      const request = ++generation;
      void (async () => {
        const { files } = await gitDiffFiles(cwd);
        const file = files.find((entry) => entry.relative === relative);
        // Normalized equality alone cannot distinguish autocrlf from a real change.
        const kind = file?.staged && !file.unstaged ? "staged" : "unstaged";
        const diff = await gitFileDiff(cwd, relative, kind);
        if (cancelled || request !== generation) return;
        if (diff.binary || diff.tooLarge) {
          setGitBase(null);
          return;
        }
        const original = normalizeLineBreaks(diff.original);
        setGitBase({
          path,
          original,
          kind,
          lineEnding: detectLineEnding(diff.original || diff.current),
          eolOnly:
            !!(file?.staged || file?.unstaged) &&
            diff.original !== diff.current &&
            original === normalizeLineBreaks(diff.current),
        });
      })().catch(() => {
        if (!cancelled && request === generation) setGitBase(null);
      });
    };

    load();
    const onFocus = () => {
      if (!document.hidden) load();
    };
    const onGit = () => {
      if (!document.hidden) load();
    };
    let timer = 0;
    const onDisk = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        load();
        void reloadFromDisk();
      }, 50);
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    const unsubGit = subscribeGitChanged(onGit);
    const unsubWatch = watchFile(path, onDisk);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
      unsubGit();
      unsubWatch();
    };
  }, [cwd, path, reloadFromDisk, showDiff]);

  return gitBase?.path === path ? gitBase : null;
}
