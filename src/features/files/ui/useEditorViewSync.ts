import { Transaction, type Text } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { useEffect } from "react";
import type { ColorScheme } from "../../settings/model/appearance";
import { schemeExtensions } from "../editor/editorChrome";
import { preserveEditorViewport, replaceEditorDoc } from "../editor/editorDoc";
import { editorGit, setGitOriginal } from "../editor/editorGit";
import type { DiffCommentComposerTarget } from "../../source-control/ui/DiffCommentComposer";
import { diskReload, revealNavigation } from "./editorCore";
import type { EditorSelectionTarget } from "./EditorSelectionMenu";
import { editorGitConfig, editorScheme } from "./editorExtensions";
import type { EditorNavigationRequest } from "./fileEditorTypes";

type Options = {
  viewRef: { current: EditorView | null };
  colorScheme: ColorScheme;
  showDiff: boolean;
  canStage: boolean;
  gitOptionsRef: { current: NonNullable<Parameters<typeof editorGit>[0]> };
  gitOriginal: string | null;
  value: string;
  dirtyRef: { current: boolean };
  savedDocumentRef: { current: Text | null };
  setDirty: (dirty: boolean) => void;
  navigation?: EditorNavigationRequest | null;
  navigationTokenRef: { current: number | undefined };
  pendingNavigationRef: { current: EditorNavigationRequest | null };
  active: boolean;
  path: string;
  clearPinnedChunk: () => void;
  syncChunkNav: (view: EditorView, fromScroll?: boolean) => void;
  setSelectionTarget: (target: EditorSelectionTarget | null) => void;
  setCommentTarget: (target: DiffCommentComposerTarget | null) => void;
};

/** Applies React state (theme, Git baseline, disk content, navigation, focus)
 *  to an already mounted CodeMirror view without recreating it. */
export function useEditorViewSync({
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
}: Options) {
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: editorScheme.reconfigure(schemeExtensions(colorScheme)),
    });
  }, [colorScheme, viewRef]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view || !showDiff) return;
    view.dispatch({
      effects: editorGitConfig.reconfigure(editorGit(gitOptionsRef.current)),
    });
  }, [canStage, gitOptionsRef, showDiff, viewRef]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view || !showDiff) return;
    let changed = false;
    preserveEditorViewport(view, () => {
      changed = setGitOriginal(view, gitOriginal);
    });
    if (!changed) return;
    clearPinnedChunk();
    syncChunkNav(view);
  }, [
    clearPinnedChunk,
    gitOriginal,
    showDiff,
    syncChunkNav,
    viewRef,
  ]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view || !showDiff) return;
    const onScroll = () => {
      clearPinnedChunk();
      syncChunkNav(view);
    };
    view.scrollDOM.addEventListener("scroll", onScroll, { passive: true });
    return () => view.scrollDOM.removeEventListener("scroll", onScroll);
  }, [clearPinnedChunk, showDiff, syncChunkNav, path, viewRef]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view || dirtyRef.current) return;
    if (view.state.doc.toString() === value) return;
    replaceEditorDoc(view, value, {
      annotations: [Transaction.addToHistory.of(false), diskReload.of(true)],
    });
    savedDocumentRef.current = view.state.doc;
    setDirty(false);
    if (showDiff) {
      clearPinnedChunk();
      syncChunkNav(view);
    }
  }, [
    clearPinnedChunk,
    dirtyRef,
    savedDocumentRef,
    setDirty,
    showDiff,
    syncChunkNav,
    value,
    viewRef,
  ]);

  useEffect(() => {
    if (!navigation) {
      pendingNavigationRef.current = null;
      return;
    }
    if (navigationTokenRef.current !== navigation.token) {
      navigationTokenRef.current = navigation.token;
      pendingNavigationRef.current = navigation;
    }
    const pending = pendingNavigationRef.current;
    if (!pending) return;
    const view = viewRef.current;
    if (!view) return;

    let cancelled = false;
    const run = () => {
      if (cancelled || pendingNavigationRef.current !== pending) return;
      revealNavigation(view, pending);
      // Retry a clamped location only while its line has not arrived and
      // the user has not moved the caret, edited the file, or left the editor.
      if (pending.line <= view.state.doc.lines) {
        pendingNavigationRef.current = null;
      }
    };
    requestAnimationFrame(() => requestAnimationFrame(run));

    return () => {
      cancelled = true;
    };
  }, [
    navigation,
    navigationTokenRef,
    pendingNavigationRef,
    value,
    viewRef,
  ]);

  useEffect(() => {
    if (!active) return;
    const view = viewRef.current;
    if (!view) return;
    view.requestMeasure();
    const activeEl = document.activeElement;
    if (
      activeEl &&
      view.dom.contains(activeEl) &&
      activeEl !== view.contentDOM
    ) {
      return;
    }
    view.focus();
  }, [active, path, viewRef]);

  useEffect(() => {
    if (active) return;
    setSelectionTarget(null);
    setCommentTarget(null);
  }, [active, setCommentTarget, setSelectionTarget]);
}
