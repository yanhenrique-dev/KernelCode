import { useCallback, useEffect, useLayoutEffect, useState } from "react";

import { useLockOverscroll } from "../../../shared/hooks/useLockOverscroll";
import type { TranscriptScrollOptions } from "./transcriptScrollTuning";
import { useTranscriptScrollAnchors } from "./useTranscriptScrollAnchors";
import { useTranscriptScrollGestures } from "./useTranscriptScrollGestures";
import { useTranscriptScrollMotion } from "./useTranscriptScrollMotion";
import { useTranscriptScrollState } from "./useTranscriptScrollState";

/**
 * The transcript viewport: pinning to the end, releasing the pin on a manual
 * gesture, restoring it on a scroll back to the bottom, and reconciling after
 * layout settles. The history window and turn motion stay in the transcript.
 *
 * The engine is split by concern: refs and pin state, the follow/eased jump,
 * the viewport gestures, and the load/anchor layout effects.
 */
export function useTranscriptScrollEngine({
  visible,
  bottomAligned,
  blocks,
  busy,
  lastUserId,
  onJumpToBottomChange,
  onJumpToBottomReady,
  onScrollerChange,
  scheduleHistoryTrim,
  cancelHistoryTrim,
  refreshChatMotion,
  wasVisible,
  transcriptLayout,
  promptAnchor,
  anchorTurn,
  managed = false,
}: TranscriptScrollOptions) {
  const lockOverscroll = useLockOverscroll<HTMLDivElement>();
  const [scrollerEl, setScrollerEl] = useState<HTMLDivElement | null>(null);
  const {
    scroller,
    stickToBottom,
    showJumpRef,
    distanceFromBottom,
    scrollAdjustments,
    restoreScroll,
    pointerScrolling,
    pointerStart,
    touchActive,
    restReconcileTimer,
    wheelHold,
    setShowJump,
    syncPinned,
    rememberScroll,
    pinTranscript,
    resumeFollowing,
    scheduleRestReconcile,
  } = useTranscriptScrollState({
    onJumpToBottomChange,
    scheduleHistoryTrim,
    cancelHistoryTrim,
    refreshChatMotion,
  });

  if (!visible) restoreScroll.current = true;

  const { cancelSmoothScroll, followTranscript, jumpToBottom } =
    useTranscriptScrollMotion({
      scroller,
      stickToBottom,
      distanceFromBottom,
      wheelHold,
      setShowJump,
      pinTranscript,
      syncPinned,
      refreshChatMotion,
    });

  const setScroller = useCallback(
    (el: HTMLDivElement | null) => {
      scroller.current = el;
      setScrollerEl(el);
      // The Mono already has overscroll-none. Prefer native scrolling where
      // supported so its first wheel event need not wait on a blocking listener.
      const nativeOverscroll =
        bottomAligned && CSS.supports?.("overscroll-behavior", "none");
      lockOverscroll(nativeOverscroll ? null : el);
    },
    [bottomAligned, lockOverscroll, scroller],
  );

  useEffect(() => {
    onJumpToBottomReady?.(jumpToBottom);
  }, [jumpToBottom, onJumpToBottomReady]);

  // A pooled transcript outlives its pane; tell each new owner where it stands.
  useEffect(() => {
    onJumpToBottomChange?.(showJumpRef.current);
  }, [onJumpToBottomChange, showJumpRef]);

  useLayoutEffect(() => {
    onScrollerChange?.(scrollerEl);
    return () => onScrollerChange?.(null);
  }, [onScrollerChange, scrollerEl]);

  useTranscriptScrollGestures({
    visible,
    scrollerEl,
    stickToBottom,
    pointerScrolling,
    pointerStart,
    touchActive,
    restReconcileTimer,
    wheelHold,
    setShowJump,
    syncPinned,
    resumeFollowing,
    followTranscript,
    scheduleRestReconcile,
    cancelSmoothScroll,
  });

  useTranscriptScrollAnchors({
    visible,
    lastUserId,
    blocks,
    busy,
    managed,
    transcriptLayout,
    promptAnchor,
    anchorTurn,
    bottomAligned,
    scrollerEl,
    scroller,
    stickToBottom,
    restoreScroll,
    distanceFromBottom,
    wasVisible,
    pinTranscript,
    rememberScroll,
    setShowJump,
    followTranscript,
    scheduleRestReconcile,
    cancelSmoothScroll,
  });

  return {
    scroller,
    scrollerEl,
    setScroller,
    stickToBottom,
    rememberScroll,
    scrollAdjustments,
    restoreScroll,
    jumpToBottom,
    pinTranscript,
    distanceFromBottom,
    wheelHold,
  };
}
