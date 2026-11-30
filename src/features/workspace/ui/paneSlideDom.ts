import type { LayoutRect } from "../model/layout";
import { slideColumnWidths } from "../model/paneSlide";
import {
  ZERO_OFFSET,
  collapsedRect,
  edgeBackgroundOffset,
  edgeShadow,
  maxColumnWidth,
  paneBody,
  rectStyle,
  type BackgroundOffset,
  type LeavingPane,
  type PaneEnterFrom,
  type SlidePin,
} from "./paneSlideModel";

export type SlideDom = {
  tree: HTMLElement;
  box: DOMRect;
  timing: KeyframeAnimationOptions;
  animations: Animation[];
  leavingAnimations: Animation[];
  pinMode: SlidePin | null;
  backgroundFixed: boolean;
  pinned: HTMLElement[];
  pinnedWidths: HTMLElement[];
  pinnedColumns: HTMLElement[];
  pinnedBackgrounds: HTMLElement[];
  headers: HTMLElement[];
};

export function createSlideDom(
  tree: HTMLElement,
  box: DOMRect,
  timing: KeyframeAnimationOptions,
  pinMode: SlidePin | null,
  backgroundFixed: boolean,
): SlideDom {
  return {
    tree,
    box,
    timing,
    animations: [],
    leavingAnimations: [],
    pinMode,
    backgroundFixed,
    pinned: [],
    pinnedWidths: [],
    pinnedColumns: [],
    pinnedBackgrounds: [],
    headers: [],
  };
}

export function paneElement(
  dom: SlideDom,
  id: string,
): HTMLElement | undefined {
  return [...dom.tree.children].find(
    (child): child is HTMLElement =>
      child instanceof HTMLElement && child.dataset.paneId === id,
  );
}

/** Freezes a pane's content at the given rect for the length of the slide. */
export function pinPaneContent(
  dom: SlideDom,
  element: HTMLElement,
  rect: LayoutRect,
): boolean {
  const content = element.querySelector<HTMLElement>(
    ":scope > [data-pane-content]",
  );
  if (!content) return false;
  content.style.flex = "none";
  content.style.width = `${rect.w * dom.box.width}px`;
  content.style.height = `${rect.h * dom.box.height}px`;
  dom.pinned.push(element);
  return true;
}

/** The sliding pane holds its full size against the edge it rides. */
export function pinPane(
  dom: SlideDom,
  element: HTMLElement,
  rect: LayoutRect,
  edge: PaneEnterFrom,
): void {
  if (!pinPaneContent(dom, element, rect)) return;
  element.style.alignItems =
    edge === "left" ? "flex-end" : edge === "fade" ? "center" : "";
  element.style.justifyContent =
    edge === "top" ? "flex-end" : edge === "fade" ? "center" : "";
  // The dividers wait for the final layout; this edge stands in for
  // the one the pane rides.
  element.style.zIndex = "1";
  element.style.boxShadow = edgeShadow(edge);
}

/**
 * Fixes the artwork box at the workspace size while a pane slides, instead of
 * letting it rescale with the pane's animated width and height.
 *
 * The artwork spans the whole workspace, not the pane being resized. Fixing its
 * box at workspace size stops the background from rescaling and repainting a
 * blurred copy on every slide frame. `from`/`to` hold the layer in workspace
 * coordinates while its pane box moves.
 */
export function pinBackground(
  dom: SlideDom,
  element: HTMLElement,
  rect: LayoutRect,
  from: BackgroundOffset,
  to: BackgroundOffset,
  out: Animation[] = dom.animations,
): void {
  for (const layer of element.querySelectorAll<HTMLElement>(
    ".chat-background-layer, .gradient-blur-background",
  )) {
    layer.style.left = `${-rect.x * dom.box.width}px`;
    layer.style.top = `${-rect.y * dom.box.height}px`;
    layer.style.width = `${dom.box.width}px`;
    layer.style.height = `${dom.box.height}px`;
    dom.pinnedBackgrounds.push(layer);
    if (from.x !== to.x || from.y !== to.y) {
      out.push(
        layer.animate(
          [
            {
              transform: `translate3d(${from.x * dom.box.width}px, ${from.y * dom.box.height}px, 0)`,
            },
            {
              transform: `translate3d(${to.x * dom.box.width}px, ${to.y * dom.box.height}px, 0)`,
            },
          ],
          dom.timing,
        ),
      );
    }
  }
}

/** The sliding file's contents fade with it. */
export function fadePane(
  dom: SlideDom,
  element: HTMLElement,
  show: boolean,
): Animation | undefined {
  return paneBody(element)?.animate(
    [{ opacity: show ? 0 : 1 }, { opacity: show ? 1 : 0 }],
    dom.timing,
  );
}

/**
 * Moves the transcript column with its pane while it slides. Freezing the
 * content would pin the chat background too, and holding the column at the
 * narrower end released the transcript's reflow in one jump when the slide
 * ended. A width animation from the width its pane had, capped by the column's
 * own max-width, keeps both edges travelling together.
 */
export function slideColumn(
  dom: SlideDom,
  element: HTMLElement,
  start: LayoutRect,
  rect: LayoutRect,
): void {
  const column = element.querySelector<HTMLElement>("[data-transcript-column]");
  const narrow = Math.min(start.w, rect.w) * dom.box.width;
  if (column && narrow < Math.max(start.w, rect.w) * dom.box.width - 1) {
    const paneNow = element.getBoundingClientRect().width;
    const laneNow =
      column.parentElement?.getBoundingClientRect().width ?? paneNow;
    const paneOld = start.w * dom.box.width;
    const slideWidth = (target: HTMLElement) => {
      const sizes = slideColumnWidths({
        columnNow: target.getBoundingClientRect().width,
        laneNow,
        paneNow,
        paneOld,
        maxWidth: maxColumnWidth(target),
      });
      if (!sizes) return;
      target.style.width = `${sizes.to}px`;
      dom.pinnedWidths.push(target);
      dom.animations.push(
        target.animate(
          [{ width: `${sizes.from}px` }, { width: `${sizes.to}px` }],
          dom.timing,
        ),
      );
    };
    slideWidth(column);
    // The composer shares the transcript column's measure, so both
    // edges travel together.
    for (const composer of element.querySelectorAll<HTMLElement>(
      "[data-session-composer]",
    )) {
      slideWidth(composer);
    }
    // The transcript defers its observer sync while its measure moves;
    // a vertical split has no width change to protect.
    element.dataset.paneSlidePinned = "";
    dom.pinnedColumns.push(element);
  }
}

/** Slides a closed pane back out through the edge it leaves by. */
export function slideLeavingPane(
  dom: SlideDom,
  element: HTMLElement,
  pane: LeavingPane,
): void {
  pinPane(dom, element, pane.leaf.rect, pane.to);
  if (dom.backgroundFixed) {
    pinBackground(
      dom,
      element,
      pane.leaf.rect,
      ZERO_OFFSET,
      edgeBackgroundOffset(pane.to, pane.leaf.rect),
      dom.leavingAnimations,
    );
  }
  const hidden = fadePane(dom, element, false);
  if (hidden) dom.leavingAnimations.push(hidden);
  // Left filled at the end: the pane is gone by the next render.
  dom.leavingAnimations.push(
    element.animate(
      [rectStyle(pane.leaf.rect), rectStyle(collapsedRect(pane.leaf, pane.to))],
      dom.timing,
    ),
  );
}

/**
 * A chat's split header comes and goes with the split; it grows or shrinks
 * with the slide instead of shifting the chat at once.
 */
export function slideHeader(
  dom: SlideDom,
  element: HTMLElement,
  opening: boolean,
): void {
  const header = element.querySelector<HTMLElement>("[data-split-header]");
  if (!header) return;
  const height = header.offsetHeight;
  header.style.overflow = "hidden";
  dom.headers.push(header);
  const frames = [
    { height: "0px", opacity: 0 },
    { height: `${height}px`, opacity: 1 },
  ];
  const animation = header.animate(
    opening ? frames : frames.reverse(),
    dom.timing,
  );
  // A closing split's header stays shut until it unmounts.
  (opening ? dom.animations : dom.leavingAnimations).push(animation);
}

export function cancelSlideAnimations(dom: SlideDom): void {
  for (const animation of dom.animations) animation.cancel();
}

/** Releases every style the slide pinned, leaving the layout to CSS again. */
export function releaseSlideDom(dom: SlideDom): void {
  delete dom.tree.dataset.paneSliding;
  for (const element of dom.pinned) {
    element.style.alignItems = "";
    element.style.justifyContent = "";
    element.style.zIndex = "";
    element.style.boxShadow = "";
    const content = element.querySelector<HTMLElement>(
      ":scope > [data-pane-content]",
    );
    content?.style.removeProperty("flex");
    content?.style.removeProperty("width");
    content?.style.removeProperty("height");
  }
  for (const element of dom.pinnedWidths) {
    element.style.removeProperty("width");
  }
  for (const element of dom.pinnedColumns) {
    delete element.dataset.paneSlidePinned;
  }
  for (const layer of dom.pinnedBackgrounds) {
    layer.style.removeProperty("left");
    layer.style.removeProperty("top");
    layer.style.removeProperty("width");
    layer.style.removeProperty("height");
  }
  for (const header of dom.headers) header.style.overflow = "";
}
