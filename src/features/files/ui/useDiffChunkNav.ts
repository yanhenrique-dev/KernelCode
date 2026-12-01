import { useCallback, useRef, useState, type RefObject } from "react";
import {
  diffActiveChunkIndex,
  diffLineStatsForView,
  diffNavigablePositions,
  diffScrollToChunk,
} from "../editor/editorGit";
import type { EditorView } from "@codemirror/view";

export type DiffChunkState = {
  positions: number[];
  index: number;
  additions: number;
  deletions: number;
};

/**
 * Keeps the diff toolbar in sync with the editor. The pinned index survives an
 * ordinary re-measure, but a scroll or a doc change lets the active line
 * choose the chunk again.
 */
export function useDiffChunkNav(viewRef: RefObject<EditorView | null>) {
  const [chunkNav, setChunkNav] = useState<DiffChunkState | null>(null);
  const chunkNavPinnedRef = useRef<number | null>(null);

  const syncChunkNav = useCallback((view: EditorView, fromScroll = true) => {
    const positions = diffNavigablePositions(view);
    const { additions, deletions } = diffLineStatsForView(view);
    if (positions.length === 0) {
      setChunkNav((current) =>
        current && current.positions.length === 0
          ? current
          : {
              positions: [],
              index: 0,
              additions: 0,
              deletions: 0,
            },
      );
      chunkNavPinnedRef.current = null;
      return;
    }
    let index = chunkNavPinnedRef.current;
    if (
      fromScroll ||
      index === null ||
      index < 0 ||
      index >= positions.length
    ) {
      index = diffActiveChunkIndex(view, positions);
    }
    chunkNavPinnedRef.current = index;
    setChunkNav((current) => {
      if (
        current &&
        current.index === index &&
        current.additions === additions &&
        current.deletions === deletions &&
        current.positions.length === positions.length &&
        current.positions.every((pos, i) => pos === positions[i])
      ) {
        return current;
      }
      return { positions, index, additions, deletions };
    });
  }, []);

  const stepChunkNav = useCallback(
    (delta: number) => {
      const view = viewRef.current;
      if (!view || !chunkNav || chunkNav.positions.length === 0) return;
      const next = Math.min(
        chunkNav.positions.length - 1,
        Math.max(0, chunkNav.index + delta),
      );
      if (next === chunkNav.index) return;
      chunkNavPinnedRef.current = next;
      diffScrollToChunk(view, chunkNav.positions[next]);
      setChunkNav({
        positions: chunkNav.positions,
        index: next,
        additions: chunkNav.additions,
        deletions: chunkNav.deletions,
      });
    },
    [chunkNav, viewRef],
  );

  const resetChunkNav = useCallback(() => {
    setChunkNav({ positions: [], index: 0, additions: 0, deletions: 0 });
  }, []);

  const clearChunkNav = useCallback(() => {
    setChunkNav(null);
  }, []);

  const clearPinnedChunk = useCallback(() => {
    chunkNavPinnedRef.current = null;
  }, []);

  return {
    chunkNav,
    syncChunkNav,
    stepChunkNav,
    resetChunkNav,
    clearChunkNav,
    clearPinnedChunk,
  };
}
