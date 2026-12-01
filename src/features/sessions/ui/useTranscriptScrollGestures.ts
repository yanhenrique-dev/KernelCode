import { useEffect, type RefObject } from "react";

import { innerScrollerTakes } from "../../../shared/hooks/useLockOverscroll";
import { scrollClampedToBottom } from "./ActivityPhaseParts";
import { showsJumpAffordance, WHEEL_HOLD_MS } from "./transcriptScrollTuning";
import { distanceFromEnd } from "./transcriptViewport";

type Options = {
  visible: boolean;
  scrollerEl: HTMLDivElement | null;
  stickToBottom: RefObject<boolean>;
  pointerScrolling: RefObject<boolean>;
  pointerStart: RefObject<{ top: number; following: boolean } | null>;
  touchActive: RefObject<boolean>;
  restReconcileTimer: RefObject<number>;
  wheelHold: RefObject<number>;
  setShowJump: (show: boolean) => void;
  syncPinned: (el: HTMLElement) => void;
  resumeFollowing: (el: HTMLElement) => void;
  followTranscript: (el: HTMLElement | null) => void;
  scheduleRestReconcile: (el: HTMLElement) => void;
  cancelSmoothScroll: () => void;
};

/**
 * The viewport's manual gestures: wheel, pointer, keyboard and touch. Each
 * one releases the pin before it can move the content, and the rest
 * reconcile decides whether the reader came back to the end.
 */
export function useTranscriptScrollGestures({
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
}: Options) {
  useEffect(() => {
    if (!visible || !scrollerEl) return;
    const onScroll = () => {
      if (scrollerEl.isConnected && scrollerEl.clientHeight > 0) {
        syncPinned(scrollerEl);
        scheduleRestReconcile(scrollerEl);
      }
    };
    let release: ReturnType<typeof setTimeout> | undefined;
    let heldScrollTop: number | undefined;
    let heldFollowing: boolean | undefined;
    const pauseFollowing = () => {
      stickToBottom.current = false;
      setShowJump(showsJumpAffordance(scrollerEl, distanceFromEnd(scrollerEl)));
    };
    const holdFollowing = () => {
      heldScrollTop ??= scrollerEl.scrollTop;
      heldFollowing ??= stickToBottom.current;
      wheelHold.current = performance.now() + WHEEL_HOLD_MS;
      clearTimeout(release);
      release = setTimeout(() => {
        if (!scrollerEl.isConnected) return;
        if (
          heldScrollTop !== undefined &&
          scrollerEl.scrollTop < heldScrollTop &&
          !scrollClampedToBottom(scrollerEl, heldScrollTop)
        )
          pauseFollowing();
        else if (heldFollowing) resumeFollowing(scrollerEl);
        heldScrollTop = undefined;
        heldFollowing = undefined;
        followTranscript(scrollerEl);
        scheduleRestReconcile(scrollerEl);
      }, WHEEL_HOLD_MS);
    };
    const onWheel = (event: WheelEvent) => {
      if (innerScrollerTakes(scrollerEl, event)) return;
      cancelSmoothScroll();
      if (event.deltaY < 0) {
        pauseFollowing();
      } else if (event.deltaY === 0) {
        // A trackpad gesture can open with an event that carries no
        // direction, and the rest of it may reach us after the scroll has
        // moved. Hold the pin until its upward events can release it.
        holdFollowing();
      }
      scheduleRestReconcile(scrollerEl);
    };
    const onPointerDown = (event: PointerEvent) => {
      cancelSmoothScroll();
      if (event.pointerType !== "touch") pointerScrolling.current = true;
      if (event.target === scrollerEl) {
        pointerStart.current = {
          top: scrollerEl.scrollTop,
          following: stickToBottom.current,
        };
        pauseFollowing();
      }
      scheduleRestReconcile(scrollerEl);
    };
    const onPointerUp = () => {
      const start = pointerStart.current;
      pointerStart.current = null;
      if (pointerScrolling.current && scrollerEl.isConnected) {
        // A click on empty space (or an aborted selection) is not a scroll.
        // Restore the pin only when the offset did not move; dragging the
        // scrollbar changes it and keeps the pause.
        if (start?.following && scrollerEl.scrollTop === start.top)
          resumeFollowing(scrollerEl);
        else syncPinned(scrollerEl);
      }
      pointerScrolling.current = false;
      scheduleRestReconcile(scrollerEl);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      cancelSmoothScroll();
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable || target.closest("input, textarea, select"))
      )
        return;
      if (
        event.key !== "ArrowUp" &&
        event.key !== "PageUp" &&
        event.key !== "Home" &&
        !(event.key === " " && event.shiftKey)
      )
        return;
      if (!innerScrollerTakes(scrollerEl, { target, deltaX: 0, deltaY: -1 })) {
        pauseFollowing();
        scheduleRestReconcile(scrollerEl);
      }
    };
    let touchY: number | undefined;
    const onTouchStart = (event: TouchEvent) => {
      cancelSmoothScroll();
      touchY = event.touches[0]?.clientY;
      touchActive.current = true;
      holdFollowing();
    };
    const onTouchMove = (event: TouchEvent) => {
      const next = event.touches[0]?.clientY;
      if (touchY !== undefined && next !== undefined && next > touchY) {
        if (
          !innerScrollerTakes(scrollerEl, {
            target: event.target,
            deltaX: 0,
            deltaY: touchY - next,
          })
        ) {
          pauseFollowing();
        }
      }
      touchY = next;
      scheduleRestReconcile(scrollerEl);
    };
    const onTouchEnd = () => {
      touchActive.current = false;
      scheduleRestReconcile(scrollerEl);
    };
    scrollerEl.addEventListener("scroll", onScroll, { passive: true });
    scrollerEl.addEventListener("wheel", onWheel, { passive: true });
    scrollerEl.addEventListener("pointerdown", onPointerDown, {
      passive: true,
    });
    document.addEventListener("pointerup", onPointerUp, { passive: true });
    document.addEventListener("pointercancel", onPointerUp, { passive: true });
    scrollerEl.addEventListener("keydown", onKeyDown);
    scrollerEl.addEventListener("touchstart", onTouchStart, { passive: true });
    scrollerEl.addEventListener("touchmove", onTouchMove, { passive: true });
    scrollerEl.addEventListener("touchend", onTouchEnd, { passive: true });
    scrollerEl.addEventListener("touchcancel", onTouchEnd, { passive: true });
    return () => {
      cancelSmoothScroll();
      clearTimeout(release);
      clearTimeout(restReconcileTimer.current);
      restReconcileTimer.current = 0;
      pointerStart.current = null;
      touchActive.current = false;
      scrollerEl.removeEventListener("scroll", onScroll);
      scrollerEl.removeEventListener("wheel", onWheel);
      scrollerEl.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("pointerup", onPointerUp);
      document.removeEventListener("pointercancel", onPointerUp);
      pointerScrolling.current = false;
      scrollerEl.removeEventListener("keydown", onKeyDown);
      scrollerEl.removeEventListener("touchstart", onTouchStart);
      scrollerEl.removeEventListener("touchmove", onTouchMove);
      scrollerEl.removeEventListener("touchend", onTouchEnd);
      scrollerEl.removeEventListener("touchcancel", onTouchEnd);
    };
  }, [
    cancelSmoothScroll,
    scrollerEl,
    followTranscript,
    pointerScrolling,
    pointerStart,
    restReconcileTimer,
    resumeFollowing,
    scheduleRestReconcile,
    setShowJump,
    stickToBottom,
    syncPinned,
    touchActive,
    visible,
    wheelHold,
  ]);
}
