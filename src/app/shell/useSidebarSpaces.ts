import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
} from "react";
import {
  loadProjectRailOrder,
  projectRailItems,
  saveProjectRailOrder,
  sameProjectPath,
  type RecentProject,
} from "../../features/projects/model/recents";
import { useProjectSwipe } from "./useProjectSwipe";
import type { ProjectStep } from "./projectStep";

type Options = {
  inset: boolean;
  cwd: string;
  recents: RecentProject[];
  onSelectProject?: (path: string) => void;
  pendingFirstLoad: boolean;
  takeProjectStep: () => ProjectStep | null;
};

/** The inset sidebar's project spaces and their push/slide transition. */
export function useSidebarSpaces({
  inset,
  cwd,
  recents,
  onSelectProject,
  pendingFirstLoad,
  takeProjectStep,
}: Options) {
  // The inset sidebar's spaces: the projects in the rail's order, the same
  // one Project: Previous / Next steps through.
  const spaceProjects = useMemo(
    () =>
      inset ? projectRailItems(recents, cwd).map((item) => item.path) : [],
    [inset, recents, cwd],
  );
  const swipeDestination = useRef<{ from: string; to: string } | null>(null);
  const onSwipeProject = useCallback(
    (path: string) => {
      swipeDestination.current = { from: cwd, to: path };
      onSelectProject?.(path);
    },
    [cwd, onSelectProject],
  );
  const projectSwipeRef = useProjectSwipe(inset, {
    cwd,
    projects: spaceProjects,
    onSelectProject: onSelectProject ? onSwipeProject : undefined,
  });
  // Projects the rail never placed fall back to most-recent-first, which
  // reshuffles the spaces on every switch. The rail is not mounted in this
  // layout to save its order, so the spaces pin down whatever they show.
  useEffect(() => {
    if (!inset || !spaceProjects.length) return;
    const stored = loadProjectRailOrder();
    const unplaced = spaceProjects.some(
      (path) => !stored.some((saved) => sameProjectPath(saved, path)),
    );
    if (unplaced) saveProjectRailOrder(spaceProjects);
  }, [inset, spaceProjects]);
  const slideRefs = useRef<(HTMLElement | null)[]>([]);
  const previousSpace = useRef(cwd);
  // The outgoing project's header and list, copied while they are still on
  // screen, so they can be pushed away as the new ones arrive.
  const outgoingSpace = useRef<{
    to: string;
    nodes: { node: HTMLElement; scrollTop: number }[];
  } | null>(null);
  if (
    inset &&
    !sameProjectPath(previousSpace.current, cwd) &&
    outgoingSpace.current?.to !== cwd
  ) {
    outgoingSpace.current = {
      to: cwd,
      nodes: slideRefs.current.flatMap((el) => {
        if (!el?.isConnected) return [];
        const node = el.cloneNode(true) as HTMLElement;
        // A slide still holding the live copy hidden must not hide this one.
        node.style.opacity = "";
        return [{ node, scrollTop: el.scrollTop }];
      }),
    };
  }
  const spaceProjectsRef = useRef(spaceProjects);
  spaceProjectsRef.current = spaceProjects;
  const spaceSlide = useRef<{
    direction: number;
    swipe: boolean;
    overlay: HTMLDivElement | null;
    started: boolean;
    timer?: number;
    animations: Animation[];
  } | null>(null);
  const endSpaceSlide = useCallback(() => {
    const slide = spaceSlide.current;
    if (!slide) return;
    spaceSlide.current = null;
    window.clearTimeout(slide.timer);
    for (const animation of slide.animations) animation.cancel();
    slide.overlay?.remove();
    for (const el of slideRefs.current) if (el) el.style.opacity = "";
  }, []);
  // The push itself: both projects move the sidebar's full width together,
  // the old one fading out as the new one fades in.
  const startSpaceSlide = useCallback(() => {
    const slide = spaceSlide.current;
    if (!slide || slide.started) return;
    slide.started = true;
    window.clearTimeout(slide.timer);
    const aside = slideRefs.current[0]?.closest("aside");
    const distance = aside?.clientWidth ?? 240;
    const timing = slide.swipe
      ? { duration: 180, easing: "cubic-bezier(0.16, 1, 0.3, 1)" }
      : { duration: 440, easing: "cubic-bezier(0.4, 0, 0.2, 1)" };
    for (const el of slideRefs.current) {
      if (!el || typeof el.animate !== "function") continue;
      el.style.opacity = "";
      slide.animations.push(
        el.animate(
          [
            {
              transform: `translateX(${slide.direction * distance}px)`,
              opacity: 0,
            },
            { transform: "none", opacity: 1 },
          ],
          timing,
        ),
      );
    }
    for (const node of slide.overlay?.children ?? []) {
      slide.animations.push(
        (node as HTMLElement).animate(
          [
            { transform: "none", opacity: 1 },
            {
              transform: `translateX(${-slide.direction * distance}px)`,
              opacity: 0,
            },
          ],
          { ...timing, fill: "forwards" },
        ),
      );
    }
    void Promise.all(slide.animations.map((animation) => animation.finished))
      .then(() => {
        if (spaceSlide.current === slide) endSpaceSlide();
      })
      .catch(() => undefined);
  }, [endSpaceSlide]);
  // Switching projects slides the sidebar the way the spaces run, like Zen's
  // workspaces: moving right, the old project leaves to the left as the new
  // one comes in from the right, and the reverse moving left.
  useLayoutEffect(() => {
    const from = previousSpace.current;
    previousSpace.current = cwd;
    const outgoing = outgoingSpace.current;
    outgoingSpace.current = null;
    if (sameProjectPath(from, cwd)) return;
    const destination = swipeDestination.current;
    swipeDestination.current = null;
    const swipe =
      !!destination &&
      sameProjectPath(destination.from, from) &&
      sameProjectPath(destination.to, cwd);
    const step = takeProjectStep();
    if (!inset) return;
    endSpaceSlide();
    const spaces = spaceProjectsRef.current;
    const fromIndex = spaces.findIndex((path) => sameProjectPath(path, from));
    const toIndex = spaces.findIndex((path) => sameProjectPath(path, cwd));
    if (fromIndex < 0 || toIndex < 0) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    if (slideRefs.current.some((el) => el && typeof el.animate !== "function"))
      return;
    // The copies sit on an overlay over the sidebar, each where its live
    // counterpart now is, covering it until the push starts.
    const aside = slideRefs.current[0]?.closest("aside");
    let overlay: HTMLDivElement | null = null;
    if (aside && outgoing?.nodes.length) {
      overlay = document.createElement("div");
      overlay.setAttribute("aria-hidden", "true");
      overlay.inert = true;
      overlay.className =
        "pointer-events-none absolute inset-0 z-20 overflow-hidden";
      const asideRect = aside.getBoundingClientRect();
      outgoing.nodes.forEach(({ node, scrollTop }, index) => {
        const live = slideRefs.current[index];
        if (!live) return;
        const rect = live.getBoundingClientRect();
        Object.assign(node.style, {
          position: "absolute",
          left: `${rect.left - asideRect.left}px`,
          top: `${rect.top - asideRect.top}px`,
          width: `${rect.width}px`,
          height: `${rect.height}px`,
        });
        overlay!.append(node);
        node.scrollTop = scrollTop;
      });
      aside.append(overlay);
    }
    // Clicks and shortcuts can wait for first-load sessions. A swipe starts
    // immediately so disk/network latency does not hold the gesture still.
    for (const el of slideRefs.current) if (el) el.style.opacity = "0";
    spaceSlide.current = {
      // A step past either end wraps around but keeps moving the same way.
      direction:
        step && sameProjectPath(step.to, cwd)
          ? step.direction
          : toIndex > fromIndex
            ? 1
            : -1,
      overlay,
      swipe,
      started: false,
      animations: [],
      timer: swipe ? undefined : window.setTimeout(startSpaceSlide, 400),
    };
    if (swipe) startSpaceSlide();
  }, [cwd, inset, endSpaceSlide, startSpaceSlide, takeProjectStep]);
  useLayoutEffect(() => {
    if (spaceSlide.current && !pendingFirstLoad) startSpaceSlide();
  }, [cwd, pendingFirstLoad, startSpaceSlide]);
  useEffect(() => endSpaceSlide, [endSpaceSlide]);

  return { spaceProjects, slideRefs, projectSwipeRef };
}
