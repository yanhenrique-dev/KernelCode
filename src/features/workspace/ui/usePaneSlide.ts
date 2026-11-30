import {
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
  type RefObject,
} from "react";
import { beginLayoutTransition } from "../../../shared/lib/layoutTransition";
import { startMotionMeasure } from "../../../shared/lib/motionMeasure";
import type { EditorPane, LayoutLeaf, LayoutNode } from "../model/layout";
import {
  cancelSlideAnimations,
  createSlideDom,
  fadePane,
  paneElement,
  pinBackground,
  pinPane,
  pinPaneContent,
  releaseSlideDom,
  slideColumn,
  slideHeader,
  slideLeavingPane,
} from "./paneSlideDom";
import {
  ZERO_OFFSET,
  backgroundFixedOnSplit,
  collapsedRect,
  edgeBackgroundOffset,
  paneEnterFrom,
  rectStyle,
  sameRect,
  slideHoldAt,
  slidePinMode,
  type LeavingPane,
  type PaneEnterFrom,
  type RenderedPane,
} from "./paneSlideModel";
import { usePaneReveal } from "./usePaneReveal";

type PaneSlideOptions = {
  visible: boolean;
  draft: LayoutNode | null;
  leaves: readonly LayoutLeaf[];
  editorPanes: readonly EditorPane[];
  treeRef: RefObject<HTMLDivElement | null>;
};

/**
 * Keeps the panes that are entering or leaving on screen between commits and
 * animates the layout change. Returns the leaves to render, including the
 * closing panes that are still sliding out.
 */
export function usePaneSlide({
  visible,
  draft,
  leaves,
  editorPanes,
  treeRef,
}: PaneSlideOptions) {
  const knownLeaves = useRef<ReadonlyMap<string, LayoutLeaf> | null>(null);
  const shownEditorPanes = useRef(new Map<string, EditorPane>());
  const enteringPanes = useRef(new Map<string, PaneEnterFrom>());
  const leavingPanes = useRef(new Map<string, LeavingPane>());
  // A file pane slides in with its tabs but no files, and mounts its editor
  // once it has arrived, so loading the file never holds up the slide. The
  // file fades in then.
  const revealPanes = useRef(new Set<string>());
  const slideFrom = useRef<ReadonlyMap<string, LayoutLeaf> | null>(null);
  const slide = useRef<{ stop: () => void } | null>(null);
  const [, rerender] = useReducer((tick: number) => tick + 1, 0);

  const previousLeaves = knownLeaves.current;
  if (previousLeaves && visible && !draft) {
    const current = new Set(leaves.map((leaf) => leaf.id));
    const removed = [...previousLeaves.values()].filter(
      (leaf) => !current.has(leaf.id),
    );
    if (leaves.length > previousLeaves.size) {
      for (const leaf of leaves) {
        if (previousLeaves.has(leaf.id)) continue;
        enteringPanes.current.set(leaf.id, paneEnterFrom(leaf));
      }
      slideFrom.current = previousLeaves;
    } else if (
      leaves.length < previousLeaves.size &&
      removed.every((leaf) => shownEditorPanes.current.has(leaf.id))
    ) {
      // Only a file pane can outlive its layout for the slide; a session's
      // pooled transcript has already moved on.
      const order = [...previousLeaves.keys()];
      for (const leaf of removed) {
        const pane = shownEditorPanes.current.get(leaf.id);
        if (!pane) continue;
        leavingPanes.current.set(leaf.id, {
          leaf,
          pane,
          to: paneEnterFrom(leaf),
          index: order.indexOf(leaf.id),
        });
      }
      slideFrom.current = previousLeaves;
    }
  }
  knownLeaves.current = new Map(leaves.map((leaf) => [leaf.id, leaf]));
  for (const leaf of leaves) leavingPanes.current.delete(leaf.id);
  for (const id of shownEditorPanes.current.keys()) {
    if (!knownLeaves.current.has(id) && !leavingPanes.current.has(id))
      shownEditorPanes.current.delete(id);
  }
  for (const pane of editorPanes) {
    if (knownLeaves.current.has(pane.id))
      shownEditorPanes.current.set(pane.id, pane);
  }
  const rendered: RenderedPane[] = leaves.map((leaf) => ({ leaf }));
  // Leaving panes keep their place, so React moves no live pane's DOM.
  for (const leaving of leavingPanes.current.values()) {
    rendered.splice(Math.min(leaving.index, rendered.length), 0, {
      leaf: leaving.leaf,
      leaving,
    });
  }

  useLayoutEffect(() => {
    const from = slideFrom.current;
    if (!from) return;
    slideFrom.current = null;
    const entering = new Map(enteringPanes.current);
    const leaving = new Map(leavingPanes.current);
    // A slide still running jumps to its end; this one starts from the
    // committed layout.
    slide.current?.stop();
    for (const [id, edge] of entering) enteringPanes.current.set(id, edge);
    for (const [id, pane] of leaving) leavingPanes.current.set(id, pane);
    const tree = treeRef.current;
    const reduceMotion = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)",
    )?.matches;
    const finish = (reveal = false) => {
      for (const id of entering.keys()) {
        enteringPanes.current.delete(id);
        if (reveal && shownEditorPanes.current.has(id))
          revealPanes.current.add(id);
      }
      for (const id of leaving.keys()) leavingPanes.current.delete(id);
      rerender();
    };
    if (!tree || reduceMotion || typeof tree.animate !== "function") {
      finish();
      return;
    }
    const box = tree.getBoundingClientRect();
    const opening = entering.size > 0;
    // A wide pane covers more ground than the terminal dock; it takes a
    // little longer so it moves at a similar pace.
    const travel = Math.max(
      0,
      ...[
        ...[...entering.keys()].map((id) => knownLeaves.current?.get(id)),
        ...[...leaving.values()].map((pane) => pane.leaf),
      ].map((leaf) =>
        !leaf
          ? 0
          : leaf.axis === "y"
            ? leaf.rect.h * box.height
            : leaf.rect.w * box.width,
      ),
    );
    const pace = Math.min(1.5, Math.max(1, Math.sqrt(travel / 360)));
    const timing: KeyframeAnimationOptions = {
      duration: Math.round((opening ? 240 : 200) * pace),
      easing: "cubic-bezier(0.32, 0.72, 0, 1)",
      fill: "forwards",
    };
    const dom = createSlideDom(
      tree,
      box,
      timing,
      slidePinMode(),
      backgroundFixedOnSplit(),
    );
    for (const leaf of leaves) {
      const element = paneElement(dom, leaf.id);
      if (!element) continue;
      const edge = entering.get(leaf.id);
      const start = edge ? collapsedRect(leaf, edge) : from.get(leaf.id)?.rect;
      if (!start || sameRect(start, leaf.rect)) continue;
      if (edge) {
        pinPane(dom, element, leaf.rect, edge);
        const shown = shownEditorPanes.current.has(leaf.id)
          ? undefined
          : fadePane(dom, element, true);
        if (shown) dom.animations.push(shown);
      } else if (dom.pinMode === "column") {
        slideColumn(dom, element, start, leaf.rect);
      } else if (dom.pinMode) {
        // The neighbour keeps one layout for the whole slide instead of
        // rewrapping the transcript on every frame.
        pinPaneContent(
          dom,
          element,
          dom.pinMode === "final" ? leaf.rect : start,
        );
      }
      if (dom.backgroundFixed) {
        pinBackground(
          dom,
          element,
          leaf.rect,
          edge
            ? edgeBackgroundOffset(edge, leaf.rect)
            : {
                x: leaf.rect.x - start.x,
                y: leaf.rect.y - start.y,
              },
          ZERO_OFFSET,
        );
      }
      dom.animations.push(
        element.animate([rectStyle(start), rectStyle(leaf.rect)], timing),
      );
    }
    for (const pane of leaving.values()) {
      const element = paneElement(dom, pane.leaf.id);
      if (!element) continue;
      slideLeavingPane(dom, element, pane);
    }
    // A chat's split header comes and goes with the split; it grows or
    // shrinks with the slide instead of shifting the chat at once.
    const splitChanges = opening ? from.size === 1 : leaves.length === 1;
    for (const leaf of splitChanges ? leaves : []) {
      if (entering.has(leaf.id)) continue;
      const element = paneElement(dom, leaf.id);
      if (!element) continue;
      slideHeader(dom, element, opening);
    }
    tree.dataset.paneSliding = "";
    const endTransition = beginLayoutTransition();
    const all = [...dom.animations, ...dom.leavingAnimations];
    // Mounting the new pane can hold up the next frame; the slide starts
    // once that frame is out, not partway through.
    for (const animation of all) animation.pause();
    let endMeasure: (() => void) | null = null;
    const start = requestAnimationFrame(() => {
      const holdAt = slideHoldAt();
      if (holdAt != null) {
        // The harness needs a stable mid-slide frame; seek once and stay
        // paused instead of playing to the end.
        for (const animation of all) {
          const duration = animation.effect?.getTiming().duration;
          if (typeof duration === "number")
            animation.currentTime = duration * holdAt;
        }
        return;
      }
      for (const animation of all) animation.play();
      endMeasure = startMotionMeasure({
        kind: opening ? "pane-open" : "pane-close",
        plannedDuration:
          typeof timing.duration === "number" ? timing.duration : 0,
        settleFrames: 1,
        detail: {
          direction: opening ? "open" : "close",
          entering: [...entering.keys()],
          leaving: [...leaving.keys()],
          leaves: leaves.length,
          pin: dom.pinMode ?? "off",
          pace: Math.round(pace * 1000) / 1000,
          travel: Math.round(travel),
        },
      });
    });
    let stopped = false;
    const stop = () => {
      if (stopped) return;
      stopped = true;
      cancelAnimationFrame(start);
      cancelSlideAnimations(dom);
      releaseSlideDom(dom);
      endTransition();
      if (slide.current?.stop === stop) slide.current = null;
      finish(true);
      // One settle frame keeps the release of a pinned neighbour inside the
      // sample; without it the end-of-slide reflow would be invisible.
      endMeasure?.();
      endMeasure = null;
    };
    slide.current = { stop };
    // They share one timing; whichever ends first ends the slide.
    for (const animation of all) animation.onfinish = stop;
    if (!all.length) stop();
  });
  useEffect(() => () => slide.current?.stop(), []);
  usePaneReveal(revealPanes, treeRef);

  return { rendered, enteringPanes };
}
