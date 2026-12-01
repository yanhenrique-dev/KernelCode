import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import {
  placePopover,
  type PopoverAlign,
  type PopoverPosition,
  type PopoverSide,
} from "../lib/popover";
import type { PopoverAnchor } from "./PopoverContract";
import { anchorKey, anchorRect, samePosition } from "./PopoverGeometry";

type PlacementOptions = {
  anchor: PopoverAnchor;
  placementAnchor?: PopoverAnchor;
  side: PopoverSide;
  align: PopoverAlign;
  gap?: number;
  padding?: number;
  width?: number;
  minHeight?: number;
  maxHeight?: number;
  topInset: number;
  frame: RefObject<HTMLDivElement | null>;
  rendered: boolean;
};

export function usePopoverPlacement({
  anchor,
  placementAnchor,
  side,
  align,
  gap,
  padding,
  width,
  minHeight,
  maxHeight,
  topInset,
  frame,
  rendered,
}: PlacementOptions) {
  const [position, setPosition] = useState<PopoverPosition | null>(null);
  const anchorRef = useRef(anchor);
  anchorRef.current = anchor;
  const placementRef = useRef(placementAnchor);
  placementRef.current = placementAnchor;
  const key = anchorKey(placementAnchor ?? anchor);

  const place = useCallback(() => {
    const el = frame.current;
    const rect = anchorRect(placementRef.current ?? anchorRef.current);
    if (!el || !rect) return;
    const next = placePopover(
      rect,
      { width: el.offsetWidth, height: el.offsetHeight },
      { width: window.innerWidth, height: window.innerHeight },
      { side, align, gap, padding, width, minHeight, maxHeight, topInset },
    );
    setPosition((prev) => (samePosition(prev, next) ? prev : next));
    // `key` stands in for the anchor, which is read through a ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, side, align, gap, padding, width, minHeight, maxHeight, topInset]);

  // A popover can outlive the layout that placed it: a sidebar can open, a
  // split can settle, or the footer can reflow without a window resize. Keep
  // the surface on its anchor while it is open; `place` is a no-op when the
  // geometry did not change.
  useEffect(() => {
    if (!rendered) return;
    const timer = window.setInterval(place, 250);
    return () => window.clearInterval(timer);
  }, [place, rendered]);

  useLayoutEffect(() => {
    if (!rendered) return;
    place();
    // Content that lands after open — a branch list, a filtered menu — resizes
    // the surface, and a top-anchored menu has to be measured again to sit
    // above its trigger rather than drift over it.
    const observer = new ResizeObserver(place);
    if (frame.current) observer.observe(frame.current);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [place, rendered, frame]);

  return { position, anchorRef };
}
