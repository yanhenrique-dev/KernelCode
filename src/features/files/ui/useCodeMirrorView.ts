import { Compartment, type Text } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLockOverscroll } from "../../../shared/hooks/useLockOverscroll";
import { formatText } from "../../../shared/lib/format";
import { loadAutosave, loadFormatOnSave } from "../../settings/model/settings";
import { useColorScheme } from "../../settings/ui/useColorScheme";
import type { DiffCommentComposerTarget } from "../../source-control/ui/DiffCommentComposer";
import { replaceEditorDoc } from "../editor/editorDoc";
import { languageForPath } from "../editor/editorChrome";
import { setGitOriginal } from "../editor/editorGit";
import type { EditorSelectionTarget } from "./EditorSelectionMenu";
import {
  FILE_EDITOR_AUTOSAVE_DELAY_MS,
  type EditorNavigationRequest,
} from "./fileEditorTypes";
import { useDiffChunkNav } from "./useDiffChunkNav";
import { useEditorViewSync } from "./useEditorViewSync";
import { buildEditorExtensions } from "./editorExtensions";

type Options = {
  path: string;
  value: string;
  showDiff: boolean;
  formatOnSave?: boolean;
  active: boolean;
  navigation?: EditorNavigationRequest | null;
  commentPath: string;
  gitOriginal: string | null;
  onDirtyChange: (dirty: boolean) => void;
  onErrorCountChange: (count: number) => void;
  onSave: (content: string) => Promise<void>;
  canAutosave: () => boolean;
  onStageGit?: (contents: string) => Promise<void>;
  onDocChange?: (content: string) => void;
};

/**
 * Builds and maintains one CodeMirror view. The view is created once per path
 * and every callback the long-lived listeners need is read through a ref, so
 * neither a save nor a render recreates the document.
 */
export function useCodeMirrorView({
  path,
  value,
  showDiff,
  formatOnSave = true,
  active,
  navigation,
  commentPath,
  gitOriginal,
  onDirtyChange,
  onErrorCountChange,
  onSave,
  canAutosave,
  onStageGit,
  onDocChange,
}: Options) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const savedDocumentRef = useRef<Text | null>(null);
  const dirtyRef = useRef(false);
  const activeRef = useRef(active);
  const onDirtyChangeRef = useRef(onDirtyChange);
  const onErrorCountChangeRef = useRef(onErrorCountChange);
  const onSaveRef = useRef(onSave);
  const canAutosaveRef = useRef(canAutosave);
  const onStageGitRef = useRef(onStageGit);
  const canStage = onStageGit !== undefined;
  const onDocChangeRef = useRef(onDocChange);
  const valueRef = useRef(value);
  const navigationTokenRef = useRef<number | undefined>(undefined);
  const pendingNavigationRef = useRef<EditorNavigationRequest | null>(null);
  const gitOriginalRef = useRef(gitOriginal);
  const commentPathRef = useRef(commentPath);
  const lockOverscroll = useLockOverscroll<HTMLDivElement>();
  const colorScheme = useColorScheme();
  const [commentTarget, setCommentTarget] =
    useState<DiffCommentComposerTarget | null>(null);
  const [selectionTarget, setSelectionTarget] =
    useState<EditorSelectionTarget | null>(null);
  const {
    chunkNav,
    syncChunkNav,
    stepChunkNav,
    resetChunkNav,
    clearChunkNav,
    clearPinnedChunk,
  } = useDiffChunkNav(viewRef);
  const gitOptions = {
    onStage: canStage
      ? (contents: string) => onStageGitRef.current?.(contents)
      : undefined,
    onComment: setCommentTarget,
  };
  // The CodeMirror instance is created once per path; read these through refs
  // so its long-lived listeners and the git reconfigure effect never capture a
  // stale comment path or a stale set of git callbacks.
  const gitOptionsRef = useRef(gitOptions);
  gitOptionsRef.current = gitOptions;
  activeRef.current = active;
  onDirtyChangeRef.current = onDirtyChange;
  onErrorCountChangeRef.current = onErrorCountChange;
  onSaveRef.current = onSave;
  canAutosaveRef.current = canAutosave;
  onStageGitRef.current = onStageGit;
  onDocChangeRef.current = onDocChange;
  valueRef.current = value;
  gitOriginalRef.current = gitOriginal;
  commentPathRef.current = commentPath;

  const setDirty = useCallback((nextDirty: boolean) => {
    if (dirtyRef.current === nextDirty) return;
    dirtyRef.current = nextDirty;
    onDirtyChangeRef.current(nextDirty);
  }, []);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const language = new Compartment();
    let disposed = false;
    let saveGeneration = 0;
    let autosaveTimer = 0;

    const markDirty = () => {
      const saved = savedDocumentRef.current;
      setDirty(saved ? !view.state.doc.eq(saved) : false);
    };

    const save = (automatic = false) => {
      const retryPendingAutosave = autosaveTimer !== 0 && loadAutosave();
      window.clearTimeout(autosaveTimer);
      const generation = ++saveGeneration;
      void (async () => {
        const before = view.state.doc.toString();
        if (formatOnSave && loadFormatOnSave()) {
          const result = await formatText(
            path,
            before,
            view.state.selection.main.head,
          );
          if (disposed || generation !== saveGeneration) return;

          if (
            result &&
            result.formatted !== before &&
            view.state.doc.toString() === before
          ) {
            replaceEditorDoc(view, result.formatted, {
              selection: {
                anchor: Math.min(
                  Math.max(0, result.cursorOffset),
                  result.formatted.length,
                ),
              },
            });
          }
        }

        const document = view.state.doc;
        if (automatic && !canAutosaveRef.current()) return;
        try {
          await onSaveRef.current(document.toString());
        } catch {
          if (
            retryPendingAutosave &&
            !disposed &&
            generation === saveGeneration &&
            dirtyRef.current
          ) {
            scheduleAutosave();
          }
          return;
        }
        if (disposed || generation !== saveGeneration) return;
        savedDocumentRef.current = document;
        markDirty();
      })().catch(() => {
        // Formatting is optional; a formatter failure must not become an
        // unhandled rejection long after the save was requested.
      });
      return true;
    };

    function scheduleAutosave() {
      window.clearTimeout(autosaveTimer);
      if (!loadAutosave()) return;
      autosaveTimer = window.setTimeout(() => {
        autosaveTimer = 0;
        if (
          dirtyRef.current &&
          loadAutosave() &&
          canAutosaveRef.current()
        ) {
          save(true);
        }
      }, FILE_EDITOR_AUTOSAVE_DELAY_MS);
    }

    const view = new EditorView({
      doc: valueRef.current,
      parent: host,
      extensions: buildEditorExtensions({
        path,
        showDiff,
        language,
        gitOptions: gitOptionsRef.current,
        save,
        markDirty,
        scheduleAutosave,
        pendingNavigationRef,
        commentPathRef,
        onDocChangeRef,
        onLintCount: (count) => onErrorCountChangeRef.current(count),
        setSelectionTarget,
        clearPinnedChunk,
        syncChunkNav,
      }),
    });
    savedDocumentRef.current = view.state.doc;
    dirtyRef.current = false;
    viewRef.current = view;
    lockOverscroll(view.scrollDOM as HTMLDivElement);
    if (showDiff) {
      if (gitOriginalRef.current) {
        setGitOriginal(view, gitOriginalRef.current);
      }
      syncChunkNav(view);
    } else {
      resetChunkNav();
    }
    if (activeRef.current) view.focus();

    void languageForPath(path).then((extension) => {
      if (!disposed && extension) {
        view.dispatch({ effects: language.reconfigure(extension) });
      }
    });

    return () => {
      disposed = true;
      window.clearTimeout(autosaveTimer);
      onErrorCountChangeRef.current(0);
      lockOverscroll(null);
      viewRef.current = null;
      savedDocumentRef.current = null;
      clearChunkNav();
      setSelectionTarget(null);
      view.destroy();
    };
  }, [
    clearChunkNav,
    clearPinnedChunk,
    formatOnSave,
    lockOverscroll,
    path,
    resetChunkNav,
    setDirty,
    setSelectionTarget,
    showDiff,
    syncChunkNav,
  ]);

  useEditorViewSync({
    viewRef,
    colorScheme,
    showDiff,
    canStage,
    gitOptionsRef,
    gitOriginal,
    value,
    dirtyRef,
    savedDocumentRef,
    setDirty,
    navigation,
    navigationTokenRef,
    pendingNavigationRef,
    active,
    path,
    clearPinnedChunk,
    syncChunkNav,
    setSelectionTarget,
    setCommentTarget,
  });

  const dismissComment = useCallback(() => setCommentTarget(null), []);
  const dismissSelection = useCallback(() => setSelectionTarget(null), []);

  return {
    hostRef,
    chunkNav,
    stepChunkNav,
    commentTarget,
    dismissComment,
    selectionTarget,
    dismissSelection,
  };
}
