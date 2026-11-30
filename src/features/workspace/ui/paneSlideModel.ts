import type { EditorPane, LayoutLeaf, LayoutRect } from "../model/layout";

export type PaneEnterFrom = "left" | "right" | "top" | "bottom" | "fade";

export type LeavingPane = {
  leaf: LayoutLeaf;
  pane: EditorPane;
  to: PaneEnterFrom;
  /** Its place among the leaves before it closed. */
  index: number;
};

export type RenderedPane = {
  leaf: LayoutLeaf;
  leaving?: LeavingPane;
};

/** What fades as a pane comes and goes: a file's body below its tabs. */
export function paneBody(element: HTMLElement): HTMLElement | null {
  return (
    element.querySelector<HTMLElement>(
      ":scope > [data-pane-content] [data-pane-body]",
    ) ?? element.querySelector<HTMLElement>(":scope > [data-pane-content]")
  );
}

export type SlidePin = "final" | "current" | "column";
export type BackgroundOffset = { x: number; y: number };
export const ZERO_OFFSET: BackgroundOffset = { x: 0, y: 0 };

/** The column's max-width in px; Infinity when it has none. */
export function maxColumnWidth(element: HTMLElement): number {
  const value = Number.parseFloat(getComputedStyle(element).maxWidth);
  return Number.isFinite(value) ? value : Number.POSITIVE_INFINITY;
}

export function slidePinMode(): SlidePin | null {
  try {
    const value = localStorage.getItem("kernelcode.paneSlidePin");
    if (value === "none") return null;
    if (value === "final" || value === "current") return value;
  } catch {
    /* localStorage unavailable: keep the production pin. */
  }
  return "column";
}

/**
 * Fixes the artwork box at the workspace size while a pane slides, instead of
 * letting it rescale with the pane's animated width and height.
 */
export function backgroundFixedOnSplit(): boolean {
  return document.documentElement.dataset.chatBgFixedSplit === "true";
}

/** Benchmark-only freeze of the slide at a progress between 0 and 1. */
export function slideHoldAt(): number | null {
  try {
    const raw = localStorage.getItem("kernelcode.paneSlideHold");
    if (raw == null) return null;
    const value = Number(raw);
    if (Number.isFinite(value) && value >= 0 && value <= 1) return value;
  } catch {
    /* localStorage unavailable: play normally. */
  }
  return null;
}

/** Where a pane sliding in starts, or one sliding out ends. */
export function collapsedRect(
  { rect, axis }: LayoutLeaf,
  edge: PaneEnterFrom,
): LayoutRect {
  if (edge === "right") return { ...rect, x: rect.x + rect.w, w: 0 };
  if (edge === "left") return { ...rect, w: 0 };
  if (edge === "bottom") return { ...rect, y: rect.y + rect.h, h: 0 };
  if (edge === "top") return { ...rect, h: 0 };
  return axis === "y"
    ? { ...rect, y: rect.y + rect.h / 2, h: 0 }
    : { ...rect, x: rect.x + rect.w / 2, w: 0 };
}

/** Counter-offset that keeps the artwork still while a pane rides an edge. */
export function edgeBackgroundOffset(
  edge: PaneEnterFrom,
  rect: LayoutRect,
): BackgroundOffset {
  if (edge === "right") return { x: -rect.w, y: 0 };
  if (edge === "left") return { x: rect.w, y: 0 };
  if (edge === "bottom") return { x: 0, y: -rect.h };
  if (edge === "top") return { x: 0, y: rect.h };
  return ZERO_OFFSET;
}

export function edgeShadow(edge: PaneEnterFrom): string {
  const line = "var(--color-stroke)";
  if (edge === "right") return `-1px 0 0 0 ${line}`;
  if (edge === "left") return `1px 0 0 0 ${line}`;
  if (edge === "bottom") return `0 -1px 0 0 ${line}`;
  if (edge === "top") return `0 1px 0 0 ${line}`;
  return `-1px 0 0 0 ${line}, 1px 0 0 0 ${line}`;
}

export function rectStyle(rect: LayoutRect): Keyframe {
  return {
    left: `${rect.x * 100}%`,
    top: `${rect.y * 100}%`,
    width: `${rect.w * 100}%`,
    height: `${rect.h * 100}%`,
  };
}

export function sameRect(a: LayoutRect, b: LayoutRect): boolean {
  const close = (x: number, y: number) => Math.abs(x - y) < 1e-6;
  return (
    close(a.x, b.x) && close(a.y, b.y) && close(a.w, b.w) && close(a.h, b.h)
  );
}

export function paneEnterFrom({ rect, axis }: LayoutLeaf): PaneEnterFrom {
  const edge = 0.001;
  if (axis === "x") {
    if (rect.x + rect.w >= 1 - edge) return "right";
    if (rect.x <= edge) return "left";
  } else {
    if (rect.y + rect.h >= 1 - edge) return "bottom";
    if (rect.y <= edge) return "top";
  }
  return "fade";
}
