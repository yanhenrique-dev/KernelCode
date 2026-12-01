import { useCallback, useRef, type RefObject } from "react";
import { lockOverscroll } from "../../../shared/hooks/useLockOverscroll";

/** Keeps every mounted code pane and the bottom scrollbar on one horizontal
 * offset without a React render per scroll frame. */
export function useDiffHorizontalScroll(
  content: RefObject<HTMLDivElement | null>,
) {
  const horizontalBar = useRef<HTMLDivElement | null>(null);
  const horizontalPosition = useRef(0);
  const bindCodeScroller = useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    node.scrollLeft = horizontalPosition.current;
    return lockOverscroll(node, "horizontal");
  }, []);
  const bindHorizontalBar = useCallback((node: HTMLDivElement | null) => {
    horizontalBar.current = node;
    if (!node) return;
    const detach = lockOverscroll(node, "horizontal");
    return () => {
      detach();
      horizontalBar.current = null;
    };
  }, []);
  const syncHorizontal = useCallback(
    (source: HTMLDivElement) => {
      const left = source.scrollLeft;
      if (Math.abs(left - horizontalPosition.current) < 0.5) return;
      horizontalPosition.current = left;
      for (const pane of content.current?.querySelectorAll<HTMLDivElement>(
        ".diff-review-code-scroll",
      ) ?? [])
        if (pane !== source) pane.scrollLeft = left;
      if (horizontalBar.current && horizontalBar.current !== source)
        horizontalBar.current.scrollLeft = left;
    },
    [content],
  );
  return { bindCodeScroller, bindHorizontalBar, syncHorizontal };
}
