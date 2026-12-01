import { useCallback, useRef, type RefObject } from "react";

import { followsAfterScroll } from "./ActivityPhaseParts";
import {
  AT_END_TOLERANCE_PX,
  REST_RECONCILE_MS,
  showsJumpAffordance,
} from "./transcriptScrollTuning";
import { distanceFromEnd } from "./transcriptViewport";

type Options = {
  onJumpToBottomChange?: (show: boolean) => void;
  scheduleHistoryTrim: () => void;
  cancelHistoryTrim: () => void;
  refreshChatMotion: RefObject<(() => void) | null>;
};

/**
 * The scroll refs and the pin bookkeeping shared by the engine's hooks:
 * whether the reader follows the end, how far they are from it, and whether
 * the jump affordance is showing. No effects live here.
 */
export function useTranscriptScrollState({
  onJumpToBottomChange,
  scheduleHistoryTrim,
  cancelHistoryTrim,
  refreshChatMotion,
}: Options) {
  const scroller = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const showJumpRef = useRef(false);
  const distanceFromBottom = useRef(0);
  const lastScrollTop = useRef(0);
  const scrollAdjustments = useRef<number | undefined>(undefined);
  const pointerScrolling = useRef(false);
  const pointerStart = useRef<{ top: number; following: boolean } | null>(null);
  const touchActive = useRef(false);
  const restReconcileTimer = useRef(0);
  const wheelHold = useRef(0);
  const restoreScroll = useRef(false);

  const setShowJump = useCallback(
    (show: boolean) => {
      if (showJumpRef.current === show) return;
      showJumpRef.current = show;
      onJumpToBottomChange?.(show);
      if (show) cancelHistoryTrim();
      else scheduleHistoryTrim();
    },
    [cancelHistoryTrim, onJumpToBottomChange, scheduleHistoryTrim],
  );

  const syncPinned = useCallback(
    (el: HTMLElement) => {
      // Rendering can shrink and regrow the transcript before observers run,
      // leaving a browser-clamped offset above the new bottom. An offset alone
      // cannot identify manual scrolling. Input handlers release the pin.
      if (stickToBottom.current && !pointerScrolling.current) {
        lastScrollTop.current = el.scrollTop;
        distanceFromBottom.current = 0;
        setShowJump(false);
        return;
      }
      const wasFollowing = stickToBottom.current;
      const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
      // Content growth changes the distance without moving the reader. A
      // queued event from a previous pin must not unpin (or re-pin) the view.
      // A taller viewport or shorter transcript can also clamp the previous
      // offset to the new bottom; that is a layout adjustment, not a scroll up.
      stickToBottom.current = followsAfterScroll(
        el,
        lastScrollTop.current,
        stickToBottom.current,
      );
      lastScrollTop.current = el.scrollTop;
      distanceFromBottom.current = distance;
      if (stickToBottom.current && !wasFollowing) refreshChatMotion.current?.();
      setShowJump(!stickToBottom.current && showsJumpAffordance(el, distance));
    },
    [refreshChatMotion, setShowJump],
  );

  const rememberScroll = useCallback((el: HTMLElement) => {
    scrollAdjustments.current = el.scrollTop;
    lastScrollTop.current = el.scrollTop;
    distanceFromBottom.current =
      el.scrollHeight - el.scrollTop - el.clientHeight;
  }, []);

  const pinTranscript = useCallback(
    (el: HTMLElement | null) => {
      if (!el) return;
      el.scrollTop = el.scrollHeight;
      rememberScroll(el);
    },
    [rememberScroll],
  );

  const resumeFollowing = useCallback(
    (el: HTMLElement) => {
      stickToBottom.current = true;
      distanceFromBottom.current = 0;
      setShowJump(false);
      // The button may already be hidden, so arm the trim explicitly.
      scheduleHistoryTrim();
      pinTranscript(el);
      refreshChatMotion.current?.();
    },
    [pinTranscript, refreshChatMotion, scheduleHistoryTrim, setShowJump],
  );

  const scheduleRestReconcile = useCallback(
    (el: HTMLElement) => {
      clearTimeout(restReconcileTimer.current);
      restReconcileTimer.current = window.setTimeout(() => {
        restReconcileTimer.current = 0;
        if (!el.isConnected || el.clientHeight <= 0) return;
        // A gesture still in flight owns the viewport; never pull it back.
        if (pointerScrolling.current || touchActive.current) return;
        if (performance.now() < wheelHold.current) return;
        if (stickToBottom.current) return;
        if (distanceFromEnd(el) > AT_END_TOLERANCE_PX) return;
        resumeFollowing(el);
      }, REST_RECONCILE_MS);
    },
    [resumeFollowing],
  );

  return {
    scroller,
    stickToBottom,
    showJumpRef,
    distanceFromBottom,
    scrollAdjustments,
    pointerScrolling,
    pointerStart,
    touchActive,
    restReconcileTimer,
    wheelHold,
    restoreScroll,
    setShowJump,
    syncPinned,
    rememberScroll,
    pinTranscript,
    resumeFollowing,
    scheduleRestReconcile,
  };
}
