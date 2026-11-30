import { useLayoutEffect, type RefObject } from "react";

import { reanchorTranscriptOffset } from "./transcriptViewport";

type Input = {
  dockComposer: boolean;
  agent: boolean;
  dockedRef: RefObject<HTMLDivElement | null>;
  scroller: HTMLDivElement | null;
  sessionId: string;
};

/**
 * The composer sits under the transcript: when a strip or a card makes it
 * taller, the transcript loses that bottom edge and the lines the reader
 * could see hide behind it. Ride the scroll along with the composer's
 * growth and hand the edge back when it shrinks. A scroll already resting
 * at the end stays put: the offset lands on the new bottom either way.
 */
export function useComposerDockRide({
  dockComposer,
  agent,
  dockedRef,
  scroller,
  sessionId,
}: Input) {
  useLayoutEffect(() => {
    if (!dockComposer || agent) return;
    const composer = dockedRef.current;
    if (!composer) return;
    if (!scroller) return;
    let lastHeight: number | null = null;
    // The offset the ride left the reader at. On the way back the scrollport
    // grows first and the browser clamps the parked offset to the new, lower
    // max before this observer runs; riding from that clamped value would
    // hand back more than was taken. A user scroll drops the parked offset.
    let parkedOffset: number | null = null;
    const onScroll = () => {
      const last = scroller.scrollTop;
      // The browser clamping to the new max on a shrink also fires a scroll
      // event; reading exactly the max is that clamp (or a pinned reader),
      // not a need to drop the parked offset.
      if (
        parkedOffset != null &&
        last !== parkedOffset &&
        last !== scroller.scrollHeight - scroller.clientHeight
      ) {
        parkedOffset = null;
      }
    };
    scroller.addEventListener("scroll", onScroll, { passive: true });
    const onResize = () => {
      const height = composer.clientHeight;
      const previous = lastHeight;
      lastHeight = height;
      if (previous == null || previous === height) return;
      // The end of the transcript re-anchors itself; only a reader parked
      // above the end needs the ride. Pinned lands on the new bottom either
      // way, so the math stays inert for it.
      if (!scroller.isConnected) return;
      // A reader at the end is the transcript's own job. Its resize observer
      // re-pins before this one runs, and riding from a parked offset here
      // would leave the view a composer-height above the new bottom.
      const atEnd =
        scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight <= 1;
      if (atEnd) {
        parkedOffset = null;
        return;
      }
      // Positive delta: the composer grew into the transcript, so the reader
      // rides down by exactly the height the scrollport lost.
      const delta = height - previous;
      const before = parkedOffset ?? scroller.scrollTop;
      const after = reanchorTranscriptOffset(
        before,
        scroller.scrollHeight - scroller.clientHeight,
        delta,
      );
      if (after !== before) scroller.scrollTop = after;
      parkedOffset = after;
    };
    const observer = new ResizeObserver(onResize);
    observer.observe(composer);
    onResize();
    return () => {
      observer.disconnect();
      scroller.removeEventListener("scroll", onScroll);
    };
  }, [dockComposer, agent, dockedRef, scroller, sessionId]);
}
