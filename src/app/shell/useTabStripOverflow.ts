import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
  type WheelEvent as ReactWheelEvent,
} from "react";
import { useLockOverscroll } from "../../shared/hooks/useLockOverscroll";
import { tabStripOverflow } from "./titleTabPolicy";

/** The smallest scroll step a chevron takes, even in a narrow strip. */
const MIN_SCROLL_STEP = 112;

type TabOverflow = { left: boolean; right: boolean };

const NO_OVERFLOW: TabOverflow = { left: false, right: false };

type Options = {
  tabs: readonly { id: string }[];
  activeId: string;
  draggingId: string | null;
  tabStripRef: RefObject<HTMLDivElement | null>;
};

/**
 * Keeps the tab strip's edge chevrons in sync with its scroll position and
 * brings the active tab back into view, without letting scroll gestures leak
 * to the canvas behind it.
 */
export function useTabStripOverflow({
  tabs,
  activeId,
  draggingId,
  tabStripRef,
}: Options) {
  const lockOverscroll = useLockOverscroll<HTMLDivElement>();
  const [tabOverflow, setTabOverflow] = useState<TabOverflow>(NO_OVERFLOW);
  const activeTabRef = useRef<HTMLDivElement | null>(null);

  const setTabStripRef = useCallback(
    (el: HTMLDivElement | null) => {
      tabStripRef.current = el;
      lockOverscroll(el);
    },
    [lockOverscroll, tabStripRef],
  );

  const syncTabOverflow = useCallback(() => {
    const el = tabStripRef.current;
    const next = el
      ? tabStripOverflow(el.scrollLeft, el.clientWidth, el.scrollWidth)
      : NO_OVERFLOW;
    setTabOverflow((prev) =>
      prev.left === next.left && prev.right === next.right ? prev : next,
    );
  }, [tabStripRef]);

  const scrollTabsBy = useCallback(
    (direction: -1 | 1) => {
      const el = tabStripRef.current;
      if (!el) return;
      const amount = Math.max(el.clientWidth * 0.6, MIN_SCROLL_STEP);
      el.scrollBy({ left: direction * amount, behavior: "smooth" });
    },
    [tabStripRef],
  );

  const onWheel = useCallback(
    (event: ReactWheelEvent<HTMLDivElement>) => {
      const el = tabStripRef.current;
      if (!el || el.scrollWidth <= el.clientWidth) return;
      if (event.deltaX === 0 && event.deltaY !== 0) {
        el.scrollLeft += event.deltaY;
      }
    },
    [tabStripRef],
  );

  useEffect(() => {
    if (draggingId) return;
    activeTabRef.current?.scrollIntoView({
      inline: "nearest",
      block: "nearest",
    });
  }, [activeId, draggingId]);

  useLayoutEffect(() => {
    const el = tabStripRef.current;
    if (!el) return;
    syncTabOverflow();
    el.addEventListener("scroll", syncTabOverflow, { passive: true });
    const ro = new ResizeObserver(syncTabOverflow);
    ro.observe(el);
    return () => {
      el.removeEventListener("scroll", syncTabOverflow);
      ro.disconnect();
    };
  }, [syncTabOverflow, tabStripRef]);

  useLayoutEffect(() => {
    syncTabOverflow();
  }, [activeId, syncTabOverflow, tabs]);

  return {
    tabOverflow,
    activeTabRef,
    setTabStripRef,
    scrollTabsBy,
    onWheel,
  };
}
