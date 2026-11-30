import { useLayoutEffect, useState } from "react";

import { measureWindowStart } from "./TranscriptWindow";

type Options = {
  virtual: boolean;
  scroller: HTMLDivElement | null;
  visible: boolean;
  bottomAligned: boolean;
  turnCount: number;
  loadingEarlier: boolean;
  loadEarlierError: boolean;
};

/**
 * Offset of the virtual window inside the scroller. Measuring the window
 * itself includes the gaps and wrappers above it; summing child heights
 * misses both. Watch the content above so a page banner or a font swap cannot
 * leave the virtual offsets stale.
 */
export function useWindowStartMargin({
  virtual,
  scroller,
  visible,
  bottomAligned,
  turnCount,
  loadingEarlier,
  loadEarlierError,
}: Options) {
  const [startMargin, setStartMargin] = useState(0);

  useLayoutEffect(() => {
    if (!virtual || !scroller) return;
    const content = scroller.querySelector<HTMLElement>(
      "[data-transcript-content]",
    );
    const windowed = content?.querySelector<HTMLElement>(
      "[data-transcript-window]",
    );
    if (!content || !windowed) return;
    const update = () => {
      const next = measureWindowStart(scroller, windowed);
      setStartMargin((current) => (current === next ? current : next));
    };
    update();
    const observer = new ResizeObserver(update);
    for (const child of Array.from(content.children)) {
      if (child !== windowed) observer.observe(child);
    }
    observer.observe(scroller);
    return () => observer.disconnect();
  }, [
    virtual,
    scroller,
    visible,
    bottomAligned,
    turnCount,
    loadingEarlier,
    loadEarlierError,
  ]);

  return startMargin;
}
