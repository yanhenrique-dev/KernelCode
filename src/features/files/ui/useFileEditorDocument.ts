import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale } from "../../../shared/lib/locale";
import { displayPath } from "../../../shared/lib/paths";
import {
  gitStageContents,
  notifyGitChanged,
  readTextFile,
  writeTextFile,
} from "../../../platform/tauri/fs";
import {
  detectLineEnding,
  normalizeLineBreaks,
  restoreLineEnding,
  type LineEnding,
} from "../editor/editorDoc";
import { isUnsupportedTextFileError } from "../model/filePreview";
import { syncWatchedMtime, watchFile } from "../model/fileWatch";
import { useFileEditorGitBase } from "./useFileEditorGitBase";

export type FileEditorLoadState =
  | { status: "loading" }
  | { status: "ready"; content: string }
  | { status: "unsupported" }
  | { status: "error"; message: string };

export type FileEditorSaveState =
  | { status: "idle" | "saving" | "saved" }
  | { status: "error"; message: string };

function loadFailure(error: unknown): FileEditorLoadState {
  if (isUnsupportedTextFileError(error)) return { status: "unsupported" };
  return {
    status: "error",
    message: error instanceof Error ? error.message : String(error),
  };
}

type Options = {
  path: string;
  cwd: string;
  showDiff: boolean;
  onDirtyChange: (path: string, dirty: boolean) => void;
  onErrorCountChange?: (path: string, count: number) => void;
};

/**
 * Owns the on-disk contract of one editor tab: loading, reloading, the save
 * queue and the sheet of pending disk changes. The CodeMirror view stays in
 * useCodeMirrorView and the Git baseline in useFileEditorGitBase.
 */
export function useFileEditorDocument({
  path,
  cwd,
  showDiff,
  onDirtyChange,
  onErrorCountChange,
}: Options) {
  const { t } = useLocale();
  const [loadState, setLoadState] = useState<FileEditorLoadState>({
    status: "loading",
  });
  const [saveState, setSaveState] = useState<FileEditorSaveState>({
    status: "idle",
  });
  const [reloadKey, setReloadKey] = useState(0);
  const [draft, setDraft] = useState("");
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  const saveGeneration = useRef(0);
  const loadGeneration = useRef(0);
  const dirtyRef = useRef(false);
  const pendingDiskRef = useRef(false);
  const eolRef = useRef<LineEnding>("\n");
  const onDirtyChangeRef = useRef(onDirtyChange);
  onDirtyChangeRef.current = onDirtyChange;

  const applyDiskContent = useCallback((raw: string) => {
    // CodeMirror documents are LF-only; keep the editor in that convention
    // and restore the file's own line endings on save. Feeding CRLF text
    // into the LF document doubles every line (see editorDoc.ts).
    eolRef.current = detectLineEnding(raw);
    const content = normalizeLineBreaks(raw);
    setLoadState((current) => {
      if (current.status === "ready" && current.content === content) {
        return current;
      }
      return { status: "ready", content };
    });
    setDraft(content);
  }, []);

  const reloadFromDisk = useCallback(
    async (force = false) => {
      const generation = ++loadGeneration.current;
      try {
        const content = await readTextFile(path);
        if (generation !== loadGeneration.current) return;
        if (dirtyRef.current && !force) {
          pendingDiskRef.current = true;
          return;
        }
        pendingDiskRef.current = false;
        if (force && dirtyRef.current) {
          dirtyRef.current = false;
          onDirtyChangeRef.current(path, false);
        }
        applyDiskContent(content);
      } catch (error: unknown) {
        if (generation !== loadGeneration.current) return;
        if (dirtyRef.current && !force) {
          pendingDiskRef.current = true;
          return;
        }
        setLoadState(loadFailure(error));
      }
    },
    [applyDiskContent, path],
  );

  useEffect(() => {
    dirtyRef.current = false;
    pendingDiskRef.current = false;
    let cancelled = false;
    setLoadState({ status: "loading" });
    setSaveState({ status: "idle" });
    const generation = ++loadGeneration.current;
    void readTextFile(path)
      .then((content) => {
        if (cancelled || generation !== loadGeneration.current) return;
        applyDiskContent(content);
      })
      .catch((error: unknown) => {
        if (cancelled || generation !== loadGeneration.current) return;
        setLoadState(loadFailure(error));
      });
    return () => {
      cancelled = true;
    };
  }, [applyDiskContent, path, reloadKey]);

  const gitDiff = useFileEditorGitBase({
    path,
    cwd,
    showDiff,
    reloadFromDisk,
  });

  useEffect(() => {
    if (loadState.status !== "ready") return;
    let timer = 0;
    const stop = watchFile(path, () => {
      if (dirtyRef.current) {
        pendingDiskRef.current = true;
        setSaveState({
          status: "error",
          message: t("editor.status.disk_changed"),
        });
        return;
      }
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        void reloadFromDisk();
      }, 50);
    });
    return () => {
      window.clearTimeout(timer);
      stop();
    };
  }, [loadState.status, path, reloadFromDisk, t]);

  const save = useCallback(
    async (content: string) => {
      const generation = ++saveGeneration.current;
      setSaveState({ status: "saving" });
      const serializedContent = restoreLineEnding(content, eolRef.current);
      const operation = saveQueue.current.then(() =>
        writeTextFile(path, serializedContent),
      );
      saveQueue.current = operation.catch(() => {});
      try {
        await operation;
        await syncWatchedMtime(path);
        notifyGitChanged();
        if (generation === saveGeneration.current) {
          setSaveState({ status: "saved" });
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (generation === saveGeneration.current) {
          setSaveState({ status: "error", message });
        }
        throw error;
      }
    },
    [path],
  );

  const stageGit = useCallback(
    async (contents: string) => {
      const relative = displayPath(path, cwd);
      if (!cwd || cwd === "~" || !relative || relative === path) {
        throw new Error(t("editor.stage.error"));
      }
      if (!gitDiff || gitDiff.kind !== "unstaged") {
        throw new Error(t("files.editor.only_unstaged"));
      }
      try {
        // Keep the index convention outside the selected text hunk.
        await gitStageContents(
          cwd,
          relative,
          restoreLineEnding(contents, gitDiff.lineEnding),
        );
        notifyGitChanged();
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        setSaveState({ status: "error", message });
        throw error;
      }
    },
    [cwd, path, gitDiff, t],
  );

  const dirtyChange = useCallback(
    (dirty: boolean) => {
      dirtyRef.current = dirty;
      onDirtyChange(path, dirty);
      if (dirty) {
        setSaveState((current) =>
          current.status === "saving" ? current : { status: "idle" },
        );
        return;
      }
      if (pendingDiskRef.current) {
        pendingDiskRef.current = false;
        void reloadFromDisk();
      }
    },
    [onDirtyChange, path, reloadFromDisk],
  );

  const errorCountChange = useCallback(
    (count: number) => onErrorCountChange?.(path, count),
    [onErrorCountChange, path],
  );

  const canAutosave = useCallback(() => !pendingDiskRef.current, []);

  const relativePath = path.startsWith(`${cwd}/`)
    ? path.slice(cwd.length + 1)
    : path;

  return {
    loadState,
    saveState,
    draft,
    setDraft,
    gitDiff,
    gitOriginal: gitDiff?.original ?? null,
    save,
    stageGit,
    dirtyChange,
    errorCountChange,
    canAutosave,
    relativePath,
    reloadKey,
    retry: () => setReloadKey((value) => value + 1),
  };
}
