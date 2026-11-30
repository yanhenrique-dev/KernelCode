import {
  startTransition,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";

import { syncTranscriptViewport } from "./transcriptViewport";

/**
 * Turns built before a transcript first paints. Every turn in the initial
 * window costs markdown work on open, so paint the latest few (more if they
 * leave the viewport short) and build the rest of the window after.
 */
export const FIRST_PAINT_TURNS = 3;

type Options = {
  visibleTurnCount: number;
  setVisibleTurnCount: Dispatch<SetStateAction<number>>;
  visible: boolean;
  bottomAligned: boolean;
  initialTurns: number;
  pageSize: number;
  hasEarlier: boolean;
  loadEarlierOnScroll: boolean;
  onLoadEarlier?: (beforePrepend: () => void) => Promise<void>;
  turnCount: number;
  turnsRef: RefObject<readonly unknown[]>;
  virtual: boolean;
  scroller: RefObject<HTMLDivElement | null>;
  scrollerEl: HTMLDivElement | null;
  stickToBottom: RefObject<boolean>;
  pinTranscript: (element: HTMLElement | null) => void;
  rememberScroll: (element: HTMLElement) => void;
  distanceFromBottom: RefObject<number>;
  searchQuery: string;
  trimHistoryRef: RefObject<() => void>;
};

/**
 * The transcript's history window: the opening page, paging older turns in
 * above the viewport without moving what the reader sees, and trimming that
 * history back once the reader is following the end again.
 */
export function useTranscriptHistory({
  visibleTurnCount,
  setVisibleTurnCount,
  visible,
  bottomAligned,
  initialTurns,
  pageSize,
  hasEarlier,
  loadEarlierOnScroll,
  onLoadEarlier,
  turnCount,
  turnsRef,
  virtual,
  scroller,
  scrollerEl,
  stickToBottom,
  pinTranscript,
  rememberScroll,
  distanceFromBottom,
  searchQuery,
  trimHistoryRef,
}: Options) {
  // Nothing is prepended yet, so virtua measures from the start of the list.
  const [prepending, setPrepending] = useState(false);
  const prependTurnCount = useRef(-1);
  const [loadingEarlier, setLoadingEarlier] = useState(false);
  const [loadEarlierError, setLoadEarlierError] = useState(false);
  const loadEarlierPending = useRef(false);
  const prependHeight = useRef<number | null>(null);
  const prependAnchor = useRef<{ element: HTMLElement; top: number } | null>(
    null,
  );
  const visibleTurnCountRef = useRef(visibleTurnCount);
  visibleTurnCountRef.current = visibleTurnCount;
  const searchingRef = useRef(false);
  searchingRef.current = !!searchQuery;

  const firstVisibleTurn = Math.max(0, turnCount - visibleTurnCount);

  // End the prepend measurement window once the older page has rendered.
  useLayoutEffect(() => {
    if (!prepending || prependTurnCount.current < 0) return;
    if (turnCount === prependTurnCount.current) return;
    prependTurnCount.current = -1;
    setPrepending(false);
  }, [prepending, turnCount]);

  // A page that resolves without inserting anything would otherwise leave
  // shift armed forever; every later append would anchor from the end.
  useEffect(() => {
    if (!prepending) return;
    const timer = window.setTimeout(() => {
      if (turnsRef.current.length !== prependTurnCount.current) return;
      prependTurnCount.current = -1;
      setPrepending(false);
    }, 1_000);
    return () => window.clearTimeout(timer);
  }, [prepending, turnsRef]);

  // Turns paged in while reading earlier stay mounted only while the reader
  // is up there. Once following the end again, or hidden while following it,
  // the window returns to its opening size. Removing turns above a pinned
  // viewport leaves what the reader sees in place.
  trimHistoryRef.current = () => {
    const el = scroller.current;
    if (
      !stickToBottom.current ||
      searchingRef.current ||
      visibleTurnCountRef.current <= initialTurns
    )
      return;
    const selection = window.getSelection();
    if (
      el &&
      selection &&
      !selection.isCollapsed &&
      (el.contains(selection.anchorNode) || el.contains(selection.focusNode))
    )
      return;
    setVisibleTurnCount(initialTurns);
  };
  useEffect(() => {
    if (!visible) trimHistoryRef.current();
  }, [trimHistoryRef, visible]);

  useLayoutEffect(() => {
    const previousHeight = prependHeight.current;
    const el = scroller.current;
    if (!el) return;
    if (previousHeight == null) {
      // The opening window grows above the screen. Settle the offset in this
      // commit: a scroll event queued by an earlier pin would otherwise read
      // the taller transcript first and unpin it partway up. The insert can
      // also nudge the offset itself, so do not read that as the reader
      // scrolling; a wheel or touch has already released the pin.
      if (stickToBottom.current) {
        syncTranscriptViewport(el);
        pinTranscript(el);
      } else {
        el.scrollTop =
          el.scrollHeight - el.clientHeight - distanceFromBottom.current;
        rememberScroll(el);
      }
      return;
    }
    prependHeight.current = null;
    const anchor = prependAnchor.current;
    prependAnchor.current = null;
    const shift = anchor?.element.isConnected
      ? anchor.element.getBoundingClientRect().top -
        el.getBoundingClientRect().top +
        el.scrollTop -
        anchor.top
      : el.scrollHeight - previousHeight;
    el.scrollTop += shift;
    rememberScroll(el);
  }, [
    distanceFromBottom,
    pinTranscript,
    rememberScroll,
    scroller,
    stickToBottom,
    visibleTurnCount,
  ]);

  // Short turns can leave the first paint with empty space above them, and
  // the rest of the window arriving later would then push everything down.
  // Top up before painting until the viewport is covered.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el || el.clientHeight === 0) return;
    if (visibleTurnCount >= Math.min(initialTurns, turnCount)) return;
    if (el.scrollHeight > el.clientHeight) return;
    setVisibleTurnCount((count) =>
      Math.min(initialTurns, count + FIRST_PAINT_TURNS),
    );
  }, [
    initialTurns,
    scroller,
    setVisibleTurnCount,
    turnCount,
    visibleTurnCount,
  ]);

  useEffect(() => {
    if (bottomAligned || !visible || visibleTurnCount >= initialTurns) return;
    // Paint the opening window first, then warm one historical turn at a time.
    // Expanding all twenty at once forced a large synchronous WebKit layout.
    let timer = 0;
    const frame = requestAnimationFrame(() => {
      timer = window.setTimeout(() => {
        if (stickToBottom.current)
          startTransition(() =>
            setVisibleTurnCount((count) => Math.min(initialTurns, count + 1)),
          );
      }, 16);
    });
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  }, [
    bottomAligned,
    initialTurns,
    setVisibleTurnCount,
    stickToBottom,
    visible,
    visibleTurnCount,
  ]);

  const prepareToPrepend = useCallback(() => {
    if (virtual) {
      // virtua keeps the reader's position measured from the end of the list
      // for the render that inserts the older page.
      prependTurnCount.current = turnsRef.current.length;
      setPrepending(true);
      return;
    }
    const el = scroller.current;
    if (el) {
      prependHeight.current = el.scrollHeight;
      prependAnchor.current = null;
      if (bottomAligned) {
        const viewportTop = el.getBoundingClientRect().top;
        for (const turn of el.querySelectorAll<HTMLElement>(
          ".transcript-turn",
        )) {
          const rect = turn.getBoundingClientRect();
          if (rect.bottom <= viewportTop) continue;
          // Content coordinates keep subsequent native scrolling independent
          // of the height added above this exact message.
          prependAnchor.current = {
            element: turn,
            top: rect.top - viewportTop + el.scrollTop,
          };
          break;
        }
      }
    }
    stickToBottom.current = false;
  }, [bottomAligned, scroller, stickToBottom, turnsRef, virtual]);

  const loadEarlier = useCallback(async () => {
    if (loadEarlierPending.current) return;
    if (firstVisibleTurn === 0 && (!onLoadEarlier || !hasEarlier)) return;
    setLoadEarlierError(false);
    if (!virtual && firstVisibleTurn > 0) {
      prepareToPrepend();
      setVisibleTurnCount((count) => Math.min(turnCount, count + pageSize));
      return;
    }
    if (!onLoadEarlier || !hasEarlier) return;
    loadEarlierPending.current = true;
    setLoadingEarlier(true);
    try {
      // Snapshot at the arrival of the page, after any scrolling or streamed
      // output during the request, and before the older DOM is inserted.
      let prepared = false;
      await onLoadEarlier(() => {
        prepareToPrepend();
        prepared = true;
      });
      if (prepared) setVisibleTurnCount((count) => count + pageSize);
    } catch {
      prependHeight.current = null;
      prependAnchor.current = null;
      // The window would otherwise stay in shift mode after a failed page,
      // treating every later append as a prepend.
      prependTurnCount.current = -1;
      setPrepending(false);
      setLoadEarlierError(true);
    } finally {
      loadEarlierPending.current = false;
      setLoadingEarlier(false);
    }
  }, [
    firstVisibleTurn,
    hasEarlier,
    onLoadEarlier,
    pageSize,
    prepareToPrepend,
    setLoadingEarlier,
    setLoadEarlierError,
    setVisibleTurnCount,
    turnCount,
    virtual,
  ]);

  useEffect(() => {
    if (!loadEarlierOnScroll || !visible || !scrollerEl) return;
    let previousTop = scrollerEl.scrollTop;
    const onScroll = () => {
      const top = scrollerEl.scrollTop;
      const scrollingUp = top < previousTop;
      previousTop = top;
      if (scrollingUp && top <= 160 && !stickToBottom.current)
        void loadEarlier();
    };
    // A short page may fit the viewport, so scrolling upward can reach the
    // boundary without changing scrollTop or firing a scroll event.
    const onWheel = (event: WheelEvent) => {
      if (event.deltaY < 0 && scrollerEl.scrollTop <= 160) void loadEarlier();
    };
    scrollerEl.addEventListener("scroll", onScroll, { passive: true });
    scrollerEl.addEventListener("wheel", onWheel, { passive: true });
    return () => {
      scrollerEl.removeEventListener("scroll", onScroll);
      scrollerEl.removeEventListener("wheel", onWheel);
    };
  }, [loadEarlier, loadEarlierOnScroll, scrollerEl, stickToBottom, visible]);

  const resetHistory = useCallback(() => {
    stickToBottom.current = true;
    prependHeight.current = null;
    setVisibleTurnCount(initialTurns);
  }, [initialTurns, setVisibleTurnCount, stickToBottom]);

  return {
    prepending,
    loadingEarlier,
    loadEarlierError,
    firstVisibleTurn,
    prepareToPrepend,
    loadEarlier,
    resetHistory,
    visibleTurnCountRef,
  };
}
