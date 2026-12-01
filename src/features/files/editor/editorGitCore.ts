import { Chunk, type DiffConfig } from "@codemirror/merge";
import {
  Facet,
  StateEffect,
  StateField,
  Text,
  type Transaction,
} from "@codemirror/state";
import type { UnifiedLine } from "../../source-control/model/unifiedDiff";

export const DIFF_CONFIG = { scanLimit: 5_000, timeout: 100 };

export const setOriginalEffect = StateEffect.define<string | null>();

export type GitTextRange = { from: number; to: number };

export type GitStageHandler = (contents: string) => Promise<void> | void;
export type GitCommentTarget = { line: UnifiedLine; anchor: DOMRect };
export type GitCommentHandler = (target: GitCommentTarget) => void;

export const gitStageFacet = Facet.define<
  GitStageHandler,
  GitStageHandler | null
>({
  combine: (values) => values[0] ?? null,
});

export const gitCommentFacet = Facet.define<
  GitCommentHandler,
  GitCommentHandler | null
>({
  combine: (values) => values[0] ?? null,
});

export function textFromString(value: string): Text {
  return Text.of(value.split("\n"));
}

export function sameText(a: Text | null, b: Text | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.eq(b);
}

export const originalField = StateField.define<Text | null>({
  create() {
    return null;
  },
  update(value, tr) {
    for (const effect of tr.effects) {
      if (effect.is(setOriginalEffect)) {
        return effect.value == null ? null : textFromString(effect.value);
      }
    }
    return value;
  },
});

export const chunksField = StateField.define<readonly Chunk[]>({
  create(state) {
    return chunksFor(state.field(originalField), state.doc);
  },
  update(chunks, tr) {
    const original = tr.state.field(originalField);
    if (tr.effects.some((effect) => effect.is(setOriginalEffect))) {
      return chunksFor(original, tr.state.doc);
    }
    if (!original) return [];
    if (tr.docChanged) {
      // Disk reloads replace the whole document. Incremental updateB can
      // keep stale hunks until the editor is recreated.
      if (replacesEntireDoc(tr)) {
        return chunksFor(original, tr.state.doc);
      }
      return Chunk.updateB(
        chunks,
        original,
        tr.state.doc,
        tr.changes,
        DIFF_CONFIG,
      );
    }
    return chunks;
  },
});

export function chunksFor(
  original: Text | null,
  current: Text,
  diffConfig: DiffConfig = DIFF_CONFIG,
): readonly Chunk[] {
  if (!original) return [];
  return Chunk.build(original, current, diffConfig);
}

function replacesEntireDoc(tr: Transaction): boolean {
  let from = tr.startState.doc.length;
  let to = 0;
  let changed = false;
  tr.changes.iterChangedRanges((fromA, toA) => {
    changed = true;
    from = Math.min(from, fromA);
    to = Math.max(to, toA);
  });
  return changed && from === 0 && to === tr.startState.doc.length;
}

export function widgetPos(doc: Text, chunk: Chunk): number {
  if (doc.length === 0) return 0;
  return Math.min(chunk.fromB, doc.length);
}

export function deletedLineTexts(original: Text, chunk: Chunk): string[] {
  if (chunk.fromA === chunk.toA) return [];
  return original
    .sliceString(chunk.fromA, Math.max(chunk.fromA, chunk.toA - 1))
    .split("\n");
}

export function diffLineStats(
  doc: Text,
  chunks: readonly Chunk[],
  original: Text | null,
): { additions: number; deletions: number } {
  if (!original || chunks.length === 0) {
    return { additions: 0, deletions: 0 };
  }
  let additions = 0;
  let deletions = 0;
  for (const chunk of chunks) {
    const insertion = chunk.fromB !== chunk.toB;
    const deletion = chunk.fromA !== chunk.toA;
    if (deletion) {
      deletions += deletedLineTexts(original, chunk).length;
    }
    if (insertion) {
      const pos = Math.min(Math.max(0, chunk.fromB), doc.length);
      const startLine = doc.lineAt(pos).number;
      const endPos = Math.max(pos, Math.min(chunk.endB, doc.length) - 1);
      additions += doc.lineAt(endPos).number - startLine + 1;
    }
  }
  return { additions, deletions };
}
