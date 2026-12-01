import { useLayoutEffect, useRef, type RefObject } from "react";

import { onLayoutTransitionEnd } from "../../../shared/lib/layoutTransition";
import type { Block } from "../model/session";
import { justSent, userTurnCount } from "../model/transcriptTurns";
import { AT_END_TOLERANCE_PX } from "./transcriptScrollTuning";
import {
  isNearBottom,
  NEAR_BOTTOM_PX,
  paneSlideDefersResize,
  riseIntoAnchor,
  syncTranscriptViewport,
} from "./transcriptViewport";
import { settleCatchUpFades } from "./wordFade";

type Options = {
  visible: boolean;
  lastUserId?: string;
  blocks: Block[];
  busy?: boolean;
  managed: boolean;
  transcriptLayout: string;
  promptAnchor: boolean;
  anchorTurn: boolean;
  bottomAligned: boolean;
  scrollerEl: HTMLDivElement | null;
  scroller: RefObject<HTMLDivElement | null>;
  stickToBottom: RefObject<boolean>;
  restoreScroll: RefObject<boolean>;
  distanceFromBottom: RefObject<number>;
  wasVisible: RefObject<boolean>;
  pinTranscript: (el: HTMLElement | null) => void;
  rememberScroll: (el: HTMLElement) => void;
  setShowJump: (show: boolean) => void;
  followTranscript: (el: HTMLElement | null) => void;
  scheduleRestReconcile: (el: HTMLElement) => void;
  cancelSmoothScroll: () => void;
};

/**
 * Loading and anchoring the transcript: the pin a new prompt owns, the rise
 * animation, the offset restored when a pooled pane becomes visible again,
 * and the follow/measure pass for streamed blocks.
 */
export function useTranscriptScrollAnchors({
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
}: Options) {
  useLayoutEffect(() => {
    // A new prompt owns the viewport; an eased jump still in flight would
    // fight the prompt-rise anchor.
    cancelSmoothScroll();
    stickToBottom.current = true;
    setShowJump(false);
    const el = scroller.current;
    syncTranscriptViewport(el);
    pinTranscript(el);
  }, [
    cancelSmoothScroll,
    lastUserId,
    pinTranscript,
    scroller,
    setShowJump,
    stickToBottom,
  ]);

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
  }, [
    visible,
    pinTranscript,
    rememberScroll,
    scroller,
    setShowJump,
    wasVisible,
    stickToBottom,
    restoreScroll,
    distanceFromBottom,
  ]);

  useLayoutEffect(() => {
    if (!visible || !stickToBottom.current) return;
    const el = scroller.current;
    syncTranscriptViewport(el);
    followTranscript(el);
  }, [blocks, busy, followTranscript, scroller, stickToBottom, visible]);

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
    stickToBottom,
  ]);
}
