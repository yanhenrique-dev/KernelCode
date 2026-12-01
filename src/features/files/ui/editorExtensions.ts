import { acceptCompletion, completionStatus } from "@codemirror/autocomplete";
import { indentLess } from "@codemirror/commands";
import { foldGutter, foldKeymap } from "@codemirror/language";
import { Compartment, Prec, type Extension } from "@codemirror/state";
import {
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
} from "@codemirror/view";
import { minimalSetup } from "codemirror";
import { isLightScheme } from "../../settings/model/appearance";
import { editorAutocomplete } from "../editor/editorAutocomplete";
import { schemeExtensions } from "../editor/editorChrome";
import {
  editorMatching,
  editorTyping,
  tryExpandEmmet,
} from "../editor/editorEditing";
import { diffNavUpdateRelevant, editorGit } from "../editor/editorGit";
import { editorLint } from "../editor/editorLint";
import { editorScrollbar } from "../editor/editorScrollbar";
import { editorSearch } from "../editor/editorSearch";
import type { EditorSelectionTarget } from "./EditorSelectionMenu";
import {
  diskReload,
  editorSelectionTarget,
  indentOrInsertTab,
  sourceNavigation,
  wrappedLineIndent,
} from "./editorCore";
import type { EditorNavigationRequest } from "./fileEditorTypes";

export const editorScheme = new Compartment();
export const editorGitConfig = new Compartment();

type GitOptions = NonNullable<Parameters<typeof editorGit>[0]>;

type Options = {
  path: string;
  showDiff: boolean;
  language: Compartment;
  gitOptions: GitOptions;
  save: (automatic?: boolean) => boolean;
  markDirty: () => void;
  scheduleAutosave: () => void;
  pendingNavigationRef: { current: EditorNavigationRequest | null };
  commentPathRef: { current: string };
  onDocChangeRef: { current: ((content: string) => void) | undefined };
  onLintCount: (count: number) => void;
  setSelectionTarget: (target: EditorSelectionTarget | null) => void;
  clearPinnedChunk: () => void;
  syncChunkNav: (view: EditorView, fromScroll?: boolean) => void;
};

/**
 * The extension stack for one CodeMirror view. The save and navigation
 * callbacks are supplied already bound to the view's lifetime so the listener
 * never captures a stale editor generation.
 */
export function buildEditorExtensions({
  path,
  showDiff,
  language,
  gitOptions,
  save,
  markDirty,
  scheduleAutosave,
  pendingNavigationRef,
  commentPathRef,
  onDocChangeRef,
  onLintCount,
  setSelectionTarget,
  clearPinnedChunk,
  syncChunkNav,
}: Options): Extension[] {
  return [
    minimalSetup,
    showDiff ? editorGitConfig.of(editorGit(gitOptions)) : [],
    // Diff tabs put the fold arrows first so each line number sits right
    // beside its +/- glyph.
    showDiff ? [foldGutter(), lineNumbers()] : [lineNumbers(), foldGutter()],
    highlightActiveLine(),
    highlightActiveLineGutter(),
    EditorView.lineWrapping,
    wrappedLineIndent,
    language.of([]),
    editorScheme.of(schemeExtensions(isLightScheme() ? "light" : "dark")),
    editorMatching,
    editorTyping(path),
    editorAutocomplete,
    editorLint(path, onLintCount),
    editorScrollbar,
    editorSearch,
    Prec.high(
      keymap.of([
        ...foldKeymap,
        { key: "Mod-s", run: () => save(), preventDefault: true },
        {
          key: "Tab",
          run: (view) => {
            if (
              completionStatus(view.state) === "active" &&
              acceptCompletion(view)
            ) {
              return true;
            }
            return tryExpandEmmet(view) || indentOrInsertTab(view);
          },
          shift: indentLess,
          preventDefault: true,
        },
      ]),
    ),
    EditorView.updateListener.of((update) => {
      if (
        update.transactions.some(
          (tr) =>
            (tr.selection || tr.docChanged) &&
            !tr.annotation(diskReload) &&
            !tr.annotation(sourceNavigation),
        )
      ) {
        pendingNavigationRef.current = null;
      }
      if (update.selectionSet) {
        setSelectionTarget(
          editorSelectionTarget(update.view, commentPathRef.current),
        );
      } else if (update.docChanged) {
        setSelectionTarget(null);
      }
      if (!update.docChanged) return;
      onDocChangeRef.current?.(update.state.doc.toString());
      if (update.transactions.some((tr) => tr.annotation(diskReload))) {
        return;
      }
      markDirty();
      scheduleAutosave();
    }),
    EditorView.domEventHandlers({
      blur: () => {
        pendingNavigationRef.current = null;
      },
    }),
    showDiff
      ? EditorView.updateListener.of((update) => {
          if (!diffNavUpdateRelevant(update)) return;
          clearPinnedChunk();
          syncChunkNav(update.view);
        })
      : [],
  ];
}
