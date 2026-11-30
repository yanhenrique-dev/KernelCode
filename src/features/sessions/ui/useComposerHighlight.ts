import { useCallback, useLayoutEffect } from "react";
import type { RefObject } from "react";

export function useComposerHighlight({
  ref,
  highlightRef,
  draft,
}: {
  ref: RefObject<HTMLTextAreaElement | null>;
  highlightRef: RefObject<HTMLDivElement | null>;
  draft: string;
}) {
  const syncHighlightScroll = useCallback(
    (el: HTMLTextAreaElement) => {
      const highlight = highlightRef.current;
      if (!highlight) return;
      highlight.scrollTop = el.scrollTop;
      highlight.scrollLeft = el.scrollLeft;
    },
    [highlightRef],
  );

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;

    // The textarea can scroll itself to keep the caret visible before React
    // commits the updated highlight text. Sync again after that commit, when
    // the overlay has enough scrollable content to accept the same offset.
    syncHighlightScroll(el);
    const frame = requestAnimationFrame(() => {
      if (ref.current === el) syncHighlightScroll(el);
    });
    return () => cancelAnimationFrame(frame);
  }, [draft, syncHighlightScroll, ref]);
  return { syncHighlightScroll };
}
