import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";

import {
  innerScrollerTakes,
  useLockOverscroll,
} from "../../../shared/hooks/useLockOverscroll";
import { onLayoutTransitionEnd } from "../../../shared/lib/layoutTransition";
import type { Block } from "../model/session";
import { justSent, userTurnCount } from "../model/transcriptTurns";
import {
  followsAfterScroll,
  scrollClampedToBottom,
} from "./ActivityPhaseParts";
import {
  distanceFromEnd,
  isNearBottom,
  NEAR_BOTTOM_PX,
  paneSlideDefersResize,
  pinToBottom,
  riseIntoAnchor,
  syncTranscriptViewport,
} from "./transcriptViewport";
import { settleCatchUpFades } from "./wordFade";

const WHEEL_HOLD_MS = 150;
/**
 * A fractional scroll offset (webview zoom, subpixel layout) can leave the
 * real end a little over one pixel away. Stay below the 2px manual-scroll
 * contract: 2px from the end is still reading, 1.5px is the end.
 */
const AT_END_TOLERANCE_PX = 1.5;
/** Quiet time after the last input or scroll before reconciling the pin. */
const REST_RECONCILE_MS = 200;

type Options = {
  visible: boolean;
  bottomAligned: boolean;
  blocks: Block[];
  busy?: boolean;
  lastUserId?: string;
  onJumpToBottomChange?: (show: boolean) => void;
  onJumpToBottomReady?: (jump: () => void) => void;
  onScrollerChange?: (element: HTMLDivElement | null) => void;
  scheduleHistoryTrim: () => void;
  cancelHistoryTrim: () => void;
  refreshChatMotion: RefObject<(() => void) | null>;
  /** Shared with the prompt-rise effect, which reads it during render. */
  wasVisible: RefObject<boolean>;
  transcriptLayout: string;
  promptAnchor: boolean;
  anchorTurn: boolean;
  managed?: boolean;
};

/**
 * The transcript viewport: pinning to the end, releasing the pin on a manual
 * gesture, restoring it on a scroll back to the bottom, and reconciling after
 * layout settles. The history window and turn motion stay in the transcript.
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
}: Options) {
  const lockOverscroll = useLockOverscroll<HTMLDivElement>();
  const scroller = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const showJumpRef = useRef(false);
  const distanceFromBottom = useRef(0);
  const lastScrollTop = useRef(0);
  const scrollAdjustments = useRef<number | undefined>(undefined);
  const pointerScrolling = useRef(false);
  const pointerStart = useRef<{ top: number; following: boolean } | null>(
    null,
  );
  const touchActive = useRef(false);
  const restReconcileTimer = useRef(0);
  const wheelHold = useRef(0);
  const smoothScrollFrame = useRef(0);
  const smoothScrolling = useRef(false);
  const restoreScroll = useRef(false);
  const [scrollerEl, setScrollerEl] = useState<HTMLDivElement | null>(null);

  if (!visible) restoreScroll.current = true;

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
      setShowJump(
        !stickToBottom.current &&
          el.scrollHeight > el.clientHeight &&
          distance > AT_END_TOLERANCE_PX,
      );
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
      pinToBottom(el);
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
    [pinTranscript, syncPinned],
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
    pinTranscript,
    refreshChatMotion,
    setShowJump,
  ]);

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
    [bottomAligned, lockOverscroll],
  );

  useEffect(() => {
    onJumpToBottomReady?.(jumpToBottom);
  }, [jumpToBottom, onJumpToBottomReady]);

  // A pooled transcript outlives its pane; tell each new owner where it stands.
  useEffect(() => {
    onJumpToBottomChange?.(showJumpRef.current);
  }, [onJumpToBottomChange]);

  useLayoutEffect(() => {
    onScrollerChange?.(scrollerEl);
    return () => onScrollerChange?.(null);
  }, [onScrollerChange, scrollerEl]);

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
      setShowJump(
        scrollerEl.scrollHeight > scrollerEl.clientHeight &&
          distanceFromEnd(scrollerEl) > AT_END_TOLERANCE_PX,
      );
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
    resumeFollowing,
    scheduleRestReconcile,
    setShowJump,
    syncPinned,
    visible,
  ]);

  useLayoutEffect(() => {
    // A new prompt owns the viewport; an eased jump still in flight would
    // fight the prompt-rise anchor.
    cancelSmoothScroll();
    stickToBottom.current = true;
    setShowJump(false);
    const el = scroller.current;
    syncTranscriptViewport(el);
    pinTranscript(el);
  }, [cancelSmoothScroll, lastUserId, pinTranscript, setShowJump]);

  // In the chat layout a sent prompt rises from the upper screen into its
  // anchored spot at the top. On mount this only plays for a session's first
  // send, and only just after it: a transcript remounted mid-reply (its tab
  // was evicted from the pool) must not replay it and hide the turn again.
  // Nor does a prompt sent while the tab was hidden: a hidden transcript does
  // not render, so it only reaches here as the tab comes back.
  const introducePrompt = useRef({ chat: false, anchor: false, visible });
  introducePrompt.current = {
    chat: transcriptLayout === "chat",
    anchor: promptAnchor && anchorTurn,
    visible,
  };
  // The prompt this has already handled, so the effect running again for the
  // same one (StrictMode replays effects of a component it places) neither
  // replays the motion nor cuts it short. Undefined until the first run.
  const introducedPrompt = useRef<{ id?: string; cancel?: () => void }>(
    undefined,
  );
  useLayoutEffect(() => {
    const previous = introducedPrompt.current;
    if (previous && previous.id === lastUserId) return;
    const mounting = !previous;
    previous?.cancel?.();
    introducedPrompt.current = { id: lastUserId };
    const { chat, anchor, visible } = introducePrompt.current;
    if (!lastUserId || !chat || !anchor || !visible) return;
    // Runs before the effect below records this render's visibility.
    if (!mounting && !wasVisible.current) return;
    if (
      mounting &&
      !(
        busy &&
        userTurnCount(blocks, managed) === 1 &&
        justSent(blocks.find((block) => block.id === lastUserId))
      )
    )
      return;
    introducedPrompt.current.cancel = riseIntoAnchor(
      scroller.current,
      lastUserId,
    );
    // Only a new prompt starts the motion; later renders must not replay it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastUserId]);

  useLayoutEffect(() => {
    const opened = visible && !wasVisible.current;
    wasVisible.current = visible;
    if (!opened) return;
    const el = scroller.current;
    if (!el) return;
    const stopSettling = settleCatchUpFades(el);
    syncTranscriptViewport(el);
    const restore = restoreScroll.current;
    restoreScroll.current = false;
    // Previously opened tabs normally retain their scroll position. Only pin
    // when the scroller looks empty after being hidden with `display: none`.
    if (el.scrollHeight <= el.clientHeight + NEAR_BOTTOM_PX) {
      stickToBottom.current = true;
      setShowJump(false);
      pinTranscript(el);
    } else if (restore && stickToBottom.current) {
      // Reattaching reset the offset to the top. Pin before any follow reads
      // that reset as the reader scrolling up and lets go of the end.
      pinTranscript(el);
    } else if (restore) {
      el.scrollTop = Math.max(
        0,
        el.scrollHeight - el.clientHeight - distanceFromBottom.current,
      );
      rememberScroll(el);
    }
    return stopSettling;
  }, [visible, pinTranscript, rememberScroll, setShowJump, wasVisible]);

  useLayoutEffect(() => {
    if (!visible || !stickToBottom.current) return;
    const el = scroller.current;
    syncTranscriptViewport(el);
    followTranscript(el);
  }, [blocks, busy, followTranscript, visible]);

  useLayoutEffect(() => {
    const el = scrollerEl;
    const inner = el?.firstElementChild;
    if (!visible || !el || !inner) return;
    let slidingTree: Element | null = null;
    let deferResize = false;
    const onResize = () => {
      // A parked transcript's scroller is detached and measures zero.
      if (!el.isConnected) {
        slidingTree = null;
        return;
      }
      const tree = el.closest("[data-pane-sliding]");
      if (!tree) {
        slidingTree = null;
      } else {
        // Read the lab override once per slide, not on every frame.
        if (tree !== slidingTree) {
          slidingTree = tree;
          deferResize = paneSlideDefersResize(el);
        }
        if (deferResize) return;
      }
      syncTranscriptViewport(el);
      followTranscript(el);
      if (bottomAligned && !stickToBottom.current)
        setShowJump(
          el.scrollHeight > el.clientHeight &&
            !isNearBottom(el, AT_END_TOLERANCE_PX),
        );
      scheduleRestReconcile(el);
    };
    const observer = new ResizeObserver(onResize);
    observer.observe(inner);
    observer.observe(el);
    const stopTransitionEnd = onLayoutTransitionEnd(onResize);
    onResize();
    return () => {
      observer.disconnect();
      stopTransitionEnd();
    };
  }, [
    bottomAligned,
    scrollerEl,
    followTranscript,
    scheduleRestReconcile,
    setShowJump,
    visible,
  ]);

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
