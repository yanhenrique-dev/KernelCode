import { LAYER } from "../lib/layers";
import type { AnchorRect, PopoverPosition } from "../lib/popover";
import type { PopoverAnchor } from "./PopoverContract";

/** Lifts a layer above the dialog it opened from, keeping submenus on top. */
export function dialogLayer(
  layer: number | undefined,
  inDialog: boolean,
): number {
  if (!inDialog) return layer ?? LAYER.popover;
  if (layer != null && layer >= LAYER.dialog) return layer;
  return (
    LAYER.dialogPopover + Math.max(0, (layer ?? LAYER.popover) - LAYER.popover)
  );
}

/** `HTMLElement` is absent when a test renders the tree on the server. */
function isElement(value: unknown): value is HTMLElement {
  return typeof HTMLElement !== "undefined" && value instanceof HTMLElement;
}

/** Reduced motion keeps the fade classes but leaves no reason to wait. */
export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export function anchorElement(anchor: PopoverAnchor): HTMLElement | null {
  if (!anchor) return null;
  if (isElement(anchor)) return anchor;
  return "current" in anchor ? anchor.current : null;
}

function toRect(rect: DOMRect | AnchorRect): AnchorRect {
  return {
    left: rect.left,
    top: rect.top,
    right: rect.right,
    bottom: rect.bottom,
    width: rect.width,
    height: rect.height,
  };
}

export function anchorRect(anchor: PopoverAnchor): AnchorRect | null {
  if (!anchor) return null;
  if (isElement(anchor)) {
    return toRect(anchor.getBoundingClientRect());
  }
  if ("current" in anchor) {
    const el = anchor.current;
    return el ? toRect(el.getBoundingClientRect()) : null;
  }
  if ("width" in anchor) return toRect(anchor);
  const { x, y } = anchor;
  return { left: x, top: y, right: x, bottom: y, width: 0, height: 0 };
}

/** Points and rects are fresh objects every render; elements keep identity. */
export function anchorKey(anchor: PopoverAnchor): unknown {
  if (!anchor || isElement(anchor) || "current" in anchor) {
    return anchor;
  }
  if ("width" in anchor) {
    return `${anchor.left}:${anchor.top}:${anchor.width}:${anchor.height}`;
  }
  return `${anchor.x}:${anchor.y}`;
}

export function samePosition(
  a: PopoverPosition | null,
  b: PopoverPosition,
): boolean {
  return (
    a != null &&
    a.side === b.side &&
    a.left === b.left &&
    a.top === b.top &&
    a.bottom === b.bottom &&
    a.width === b.width &&
    a.maxHeight === b.maxHeight
  );
}
