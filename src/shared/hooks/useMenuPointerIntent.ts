import {
  useCallback,
  useEffect,
  useRef,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from "react";

/** How long after the last scroll event the rows stop moving. */
const SCROLL_SETTLE_MS = 100;
/** Hover events fired by a scroll are not pointer intent. */
const SCROLL_HOVER_MS = 150;

type Handlers = {
  onPointerMove: (event: ReactPointerEvent<HTMLElement>) => void;
  onPointerLeave: () => void;
  onMouseOver: (event: ReactMouseEvent<HTMLElement>) => void;
  onWheel: (event: ReactWheelEvent<HTMLElement>) => void;
};

function rowFrom(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null;
  const row = target.closest<HTMLElement>("[data-menu-row]");
  if (!row || row.matches(":disabled")) return null;
  return row;
}

function rowAtPoint(
  container: HTMLElement,
  x: number,
  y: number,
): HTMLElement | null {
  for (const row of container.querySelectorAll<HTMLElement>(
    "[data-menu-row]",
  )) {
    if (row.matches(":disabled")) continue;
    const rect = row.getBoundingClientRect();
    if (x >= rect.left && x < rect.right && y >= rect.top && y < rect.bottom) {
      return row;
    }
  }
  return null;
}

function rowIndex(row: HTMLElement): number | null {
  const value = row.getAttribute("data-menu-row");
  const index = value == null ? NaN : Number(value);
  return Number.isInteger(index) ? index : null;
}

/**
 * Reports the row the pointer is really over, for menus that also move their
 * selection with the keyboard.
 *
 * Hovering follows pointermove, not mouseenter. When keyboard navigation
 * scrolls the list, the browser fires mouseenter for whatever row lands under
 * the still pointer, and that used to overwrite the keyboard selection. Wheel
 * scrolling without moving the mouse still moves the highlight, resolved once
 * the scroll settles.
 */
export function useMenuPointerIntent(
  container: HTMLElement | null,
  onRow: (index: number, row: HTMLElement) => void,
): Handlers {
  const handler = useRef(onRow);
  handler.current = onRow;
  const lastRow = useRef<HTMLElement | null>(null);
  const sawPointer = useRef(false);
  const suppressHoverUntil = useRef(0);
  const wheelPoint = useRef<{ x: number; y: number } | null>(null);
  const timer = useRef<number | null>(null);

  const report = useCallback((row: HTMLElement, force = false) => {
    if (!force && row === lastRow.current) return;
    lastRow.current = row;
    const index = rowIndex(row);
    if (index != null) handler.current(index, row);
  }, []);

  const onPointerMove = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      if (event.pointerType === "touch") return;
      sawPointer.current = true;
      const row = rowFrom(event.target);
      if (row) report(row);
    },
    [report],
  );

  const onPointerLeave = useCallback(() => {
    lastRow.current = null;
  }, []);

  // Fallback for environments without pointer events (tests, old engines).
  const onMouseOver = useCallback(
    (event: ReactMouseEvent<HTMLElement>) => {
      if (sawPointer.current) return;
      if (performance.now() < suppressHoverUntil.current) return;
      const row = rowFrom(event.target);
      if (row) report(row);
    },
    [report],
  );

  const onWheel = useCallback((event: ReactWheelEvent<HTMLElement>) => {
    wheelPoint.current = { x: event.clientX, y: event.clientY };
  }, []);

  useEffect(() => {
    if (!container) return;
    const markPointer = () => {
      sawPointer.current = true;
    };
    const onScroll = (event: Event) => {
      const target = event.target;
      // Only scrolls that move this container's rows count.
      if (!(target instanceof Node) || !target.contains(container)) return;
      suppressHoverUntil.current = performance.now() + SCROLL_HOVER_MS;
      const point = wheelPoint.current;
      if (!point) return;
      if (timer.current != null) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        timer.current = null;
        const at = wheelPoint.current;
        wheelPoint.current = null;
        if (!at) return;
        const row = rowAtPoint(container, at.x, at.y);
        if (row) report(row, true);
      }, SCROLL_SETTLE_MS);
    };
    const onKeyDown = () => {
      // Keyboard navigation owns the selection; drop a pending wheel row.
      wheelPoint.current = null;
      if (timer.current != null) {
        window.clearTimeout(timer.current);
        timer.current = null;
      }
    };
    document.addEventListener("pointermove", markPointer, true);
    document.addEventListener("scroll", onScroll, true);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointermove", markPointer, true);
      document.removeEventListener("scroll", onScroll, true);
      document.removeEventListener("keydown", onKeyDown, true);
      if (timer.current != null) window.clearTimeout(timer.current);
    };
  }, [container, report]);

  return { onPointerMove, onPointerLeave, onMouseOver, onWheel };
}
