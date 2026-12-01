import { useCallback, useRef, type RefObject } from "react";

import { distanceFromEnd, syncTranscriptViewport } from "./transcriptViewport";

type Options = {
  scroller: RefObject<HTMLDivElement | null>;
  stickToBottom: RefObject<boolean>;
  distanceFromBottom: RefObject<number>;
  wheelHold: RefObject<number>;
  setShowJump: (show: boolean) => void;
  pinTranscript: (el: HTMLElement | null) => void;
  syncPinned: (el: HTMLElement) => void;
  refreshChatMotion: RefObject<(() => void) | null>;
};

/**
 * Following the streamed end and the eased jump back to it. The eased frame
 * owns the offset while it runs, so the follow path must not snap it.
 */
export function useTranscriptScrollMotion({
  scroller,
  stickToBottom,
  distanceFromBottom,
  wheelHold,
  setShowJump,
  pinTranscript,
  syncPinned,
  refreshChatMotion,
}: Options) {
  const smoothScrollFrame = useRef(0);
  const smoothScrolling = useRef(false);

  const cancelSmoothScroll = useCallback(() => {
    if (smoothScrollFrame.current)
      cancelAnimationFrame(smoothScrollFrame.current);
    smoothScrollFrame.current = 0;
    smoothScrolling.current = false;
  }, []);

  const followTranscript = useCallback(
    (el: HTMLElement | null) => {
      if (!el) return;
      // The eased jump owns the offset while it runs; recomputing the end on
      // every streamed chunk would snap it back to a hard jump.
      if (smoothScrolling.current) return;
      // The browser can apply a manual scroll before dispatching its event.
      // Reconcile that offset before a streaming commit or observer pins it.
      syncPinned(el);
      // A gesture whose direction is not known yet may already be scrolling
      // off the main thread. Pinning now would snap it back to the end.
      if (stickToBottom.current && performance.now() >= wheelHold.current)
        pinTranscript(el);
    },
    [pinTranscript, stickToBottom, syncPinned, wheelHold],
  );

  const jumpToBottom = useCallback(() => {
    stickToBottom.current = true;
    distanceFromBottom.current = 0;
    setShowJump(false);
    const el = scroller.current;
    syncTranscriptViewport(el);
    if (!el) return;
    cancelSmoothScroll();
    const distance = distanceFromEnd(el);
    const reduced = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    // A short hop or a reduced-motion system is a plain pin; easing is only
    // for crossing a long transcript.
    if (
      reduced ||
      distance <= 120 ||
      typeof requestAnimationFrame !== "function"
    ) {
      pinTranscript(el);
      refreshChatMotion.current?.();
      return;
    }
    smoothScrolling.current = true;
    const from = el.scrollTop;
    const startedAt = performance.now();
    const duration = Math.min(320, Math.max(180, 160 + distance * 0.06));
    const step = (now: number) => {
      if (!smoothScrolling.current || !el.isConnected) {
        smoothScrolling.current = false;
        smoothScrollFrame.current = 0;
        return;
      }
      const progress = Math.min(1, (now - startedAt) / duration);
      const eased = 1 - (1 - progress) ** 3;
      const target = Math.max(0, el.scrollHeight - el.clientHeight);
      el.scrollTop = from + (target - from) * eased;
      if (progress < 1) {
        smoothScrollFrame.current = requestAnimationFrame(step);
      } else {
        smoothScrollFrame.current = 0;
        smoothScrolling.current = false;
        pinTranscript(el);
        refreshChatMotion.current?.();
      }
    };
    smoothScrollFrame.current = requestAnimationFrame(step);
    refreshChatMotion.current?.();
  }, [
    cancelSmoothScroll,
    distanceFromBottom,
    pinTranscript,
    refreshChatMotion,
    scroller,
    setShowJump,
    stickToBottom,
  ]);

  return { cancelSmoothScroll, followTranscript, jumpToBottom };
}
