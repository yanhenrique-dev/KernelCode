import { useEffect, useRef, useState, type RefObject } from "react";

import {
  clearTranscriptHighlights,
  paintTranscriptHighlights,
  transcriptMutationNeedsRepaint,
  transcriptWordRanges,
} from "../model/transcriptHighlights";

type Options = {
  scroller: RefObject<HTMLDivElement | null>;
  visible: boolean;
  visibleTurnCount: number;
  /** Re-paint after a fold opens or closes. */
  openWork: Record<string, boolean>;
};

/** Search selection plus the highlight overlay that follows rendered turns. */
export function useTranscriptSearch({
  scroller,
  visible,
  visibleTurnCount,
  openWork,
}: Options) {
  const [searchCurrent, setSearchCurrent] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const highlightOwner = useRef(Symbol("transcript-search"));

  useEffect(() => {
    const el = scroller.current;
    const owner = highlightOwner.current;
    if (!el || !visible || !searchQuery) {
      clearTranscriptHighlights(owner);
      return;
    }
    let frame = 0;
    let pending: MutationRecord[] = [];
    const paint = () => {
      const { matches, current } = transcriptWordRanges(el, searchQuery);
      paintTranscriptHighlights(owner, matches, current);
    };
    const observer = new MutationObserver((records) => {
      for (const record of records) pending.push(record);
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const changed = pending;
        pending = [];
        if (transcriptMutationNeedsRepaint(changed, searchQuery)) paint();
      });
    });
    observer.observe(el, {
      childList: true,
      characterData: true,
      subtree: true,
    });
    paint();
    return () => {
      observer.disconnect();
      if (frame) cancelAnimationFrame(frame);
      clearTranscriptHighlights(owner);
    };
  }, [scroller, visible, searchQuery, searchCurrent, visibleTurnCount, openWork]);

  return { searchCurrent, setSearchCurrent, searchQuery, setSearchQuery };
}
