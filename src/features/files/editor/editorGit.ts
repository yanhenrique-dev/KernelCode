import { EditorState, Prec, type Extension } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import {
  chunksField,
  diffLineStats,
  gitCommentFacet,
  gitStageFacet,
  originalField,
  setOriginalEffect,
  type GitCommentHandler,
  type GitStageHandler,
} from "./editorGitCore";
import { gitDecorations, gitGutter, gitRows } from "./editorGitDecorations";
import { gitHunkActions } from "./editorGitHunkBar";
import { gitOverview } from "./editorGitOverview";
import { gitTheme } from "./editorGitTheme";

export {
  findChunk,
  revertChunkAt,
  revertChunkText,
  setGitOriginal,
  stageChunkAt,
  stageChunkText,
} from "./editorGitActions";
export { deletedLineTexts, diffLineStats } from "./editorGitCore";
export type { GitCommentTarget, GitTextRange } from "./editorGitCore";
export {
  diffActiveChunkIndex,
  diffNavigablePositions,
  diffNavUpdateRelevant,
  diffScrollToChunk,
  navigableChunkPositions,
  overviewTicks,
} from "./editorGitOverview";
export type { OverviewLayout, OverviewTick } from "./editorGitOverview";

export function editorGit(options?: {
  onStage?: GitStageHandler;
  onComment?: GitCommentHandler;
}): Extension {
  return [
    options?.onStage ? gitStageFacet.of(options.onStage) : [],
    options?.onComment ? gitCommentFacet.of(options.onComment) : [],
    originalField,
    chunksField,
    gitDecorations,
    gitRows,
    // Lowest precedence puts the glyph lane after the line numbers and fold
    // gutter, right next to the code it marks.
    Prec.low(gitGutter),
    gitHunkActions,
    gitOverview,
    gitTheme,
  ];
}

export function diffLineStatsForView(view: EditorView): {
  additions: number;
  deletions: number;
} {
  return diffLineStatsFromState(view.state);
}

export function diffLineStatsFromState(state: EditorState): {
  additions: number;
  deletions: number;
} {
  return diffLineStats(
    state.doc,
    state.field(chunksField),
    state.field(originalField),
  );
}

export function stateWithGitDoc(state: EditorState, doc: string): EditorState {
  return state.update({
    changes: { from: 0, to: state.doc.length, insert: doc },
  }).state;
}

export function stateWithGitOriginalUpdated(
  state: EditorState,
  original: string | null,
): EditorState {
  return state.update({ effects: setOriginalEffect.of(original) }).state;
}

/** Apply git original (index) text to an editor state. Used by the view and by tests. */
export function stateWithGitOriginal(
  doc: string,
  original: string | null,
): EditorState {
  return EditorState.create({ doc, extensions: editorGit() }).update({
    effects: setOriginalEffect.of(original),
  }).state;
}
