import { useEffect, useState, type RefObject } from "react";

import type { Block } from "../model/session";

type Options = {
  virtual: boolean;
  scroller: RefObject<HTMLDivElement | null>;
  turns: RefObject<Block[][]>;
};

/**
 * Keeps the turns a text selection touches mounted while the virtual window
 * scrolls. Returns their indexes so the window can pin them.
 */
export function useVirtualTurnSelection({
  virtual,
  scroller,
  turns,
}: Options) {
  const [selectedTurns, setSelectedTurns] = useState<number[]>([]);

  useEffect(() => {
    if (!virtual) return;
    const update = () => {
      const selection = window.getSelection();
      const root = scroller.current;
      if (
        !root ||
        !selection ||
        selection.isCollapsed ||
        selection.rangeCount === 0
      ) {
        setSelectedTurns((current) => (current.length ? [] : current));
        return;
      }
      const range = selection.getRangeAt(0);
      const indexes: number[] = [];
      // One map per selection change; looking each row up in the full turn
      // list would turn a drag across the history into quadratic work.
      const indexById = new Map(
        turns.current.map((turn, index) => [turn[0].id, index]),
      );
      root
        .querySelectorAll<HTMLElement>("[data-transcript-turn]")
        .forEach((row) => {
          if (!range.intersectsNode(row)) return;
          const id = row.dataset.transcriptTurn;
          const index = id === undefined ? undefined : indexById.get(id);
          if (index !== undefined) indexes.push(index);
        });
      indexes.sort((a, b) => a - b);
      setSelectedTurns((current) =>
        current.length === indexes.length &&
        current.every((value, index) => value === indexes[index])
          ? current
          : indexes,
      );
    };
    document.addEventListener("selectionchange", update);
    return () => document.removeEventListener("selectionchange", update);
  }, [virtual, scroller, turns]);

  return selectedTurns;
}
