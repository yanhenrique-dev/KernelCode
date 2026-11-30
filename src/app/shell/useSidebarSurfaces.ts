import { useEffect, useLayoutEffect, useRef, useState } from "react";

/** How close to the window's left edge the pointer peeks the sidebar out. */
const PEEK_EDGE = 6;
/** Grace before a peek closes, so the pointer can cross a gap to the panel. */
const PEEK_CLOSE_DELAY = 180;
/** An open menu, not a hover preview, which keeps a peek out. */
const PEEK_HOLDING_MENU =
  "[data-popover-side]:not([role=tooltip]):not(:has([role=tooltip]))";

type Options = {
  inset: boolean;
  open: boolean;
  sidebarAvailable: boolean;
  compactRailVisible: boolean;
};

/**
 * The two temporary sidebar surfaces: the drawer that slides beside the
 * compact rail, and the inset peek that follows the window's left edge.
 */
export function useSidebarSurfaces({
  inset,
  open,
  sidebarAvailable,
  compactRailVisible,
}: Options) {
  const drawerMode = compactRailVisible && !open;
  const [drawerOpen, setDrawerOpen] = useState(false);
  const drawerRef = useRef<HTMLDivElement>(null);
  const drawerVisible = drawerMode && drawerOpen && sidebarAvailable;
  // A dismissed drawer stays mounted while it slides shut. Anything that takes
  // its place (the pinned sidebar, another view) drops it at once.
  const [drawerMounted, setDrawerMounted] = useState(false);
  const drawerClosing =
    drawerMounted && !drawerVisible && drawerMode && sidebarAvailable;
  const drawerRendered = drawerVisible || drawerClosing;
  const drawerAnimation = useRef<Animation | null>(null);

  const peekMode = inset && !open && sidebarAvailable;
  const [peekOpen, setPeekOpen] = useState(false);
  const peekOpenRef = useRef(false);
  peekOpenRef.current = peekOpen;
  const peekRef = useRef<HTMLDivElement>(null);
  const peekBackdropRef = useRef<HTMLDivElement>(null);
  const peekVisible = peekMode && peekOpen;
  const [peekMounted, setPeekMounted] = useState(false);
  const peekClosing = peekMounted && !peekVisible && peekMode;
  const peekRendered = peekVisible || peekClosing;
  const peekAnimation = useRef<Animation[] | null>(null);
  const panelOpen = open || drawerVisible || peekVisible;

  useEffect(() => {
    if (!drawerMode || !sidebarAvailable) setDrawerOpen(false);
  }, [drawerMode, sidebarAvailable]);

  useEffect(() => {
    if (drawerVisible) setDrawerMounted(true);
    else if (!drawerClosing) setDrawerMounted(false);
  }, [drawerVisible, drawerClosing]);

  // Grow the drawer's width so the workspace is pushed along with it. A
  // reversal mid-slide starts from wherever the width currently is.
  useLayoutEffect(() => {
    const drawer = drawerRef.current;
    if (!drawerRendered || !drawer) {
      drawerAnimation.current = null;
      return;
    }
    const full =
      drawer.firstElementChild instanceof HTMLElement
        ? drawer.firstElementChild.offsetWidth
        : 0;
    const from = drawerAnimation.current
      ? drawer.getBoundingClientRect().width
      : drawerClosing
        ? full
        : 0;
    drawerAnimation.current?.cancel();
    drawerAnimation.current = null;
    const reduceMotion = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    if (typeof drawer.animate !== "function" || reduceMotion) {
      if (drawerClosing) setDrawerMounted(false);
      return;
    }
    const animation = drawer.animate(
      [{ width: `${from}px` }, { width: `${drawerClosing ? 0 : full}px` }],
      drawerClosing
        ? {
            duration: 160,
            easing: "cubic-bezier(0.4, 0, 1, 1)",
            fill: "forwards",
          }
        : { duration: 200, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
    );
    drawerAnimation.current = animation;
    animation.onfinish = () => {
      if (drawerAnimation.current !== animation) return;
      drawerAnimation.current = null;
      if (drawerClosing) setDrawerMounted(false);
    };
  }, [drawerRendered, drawerClosing]);

  useEffect(() => {
    if (!peekMode) setPeekOpen(false);
  }, [peekMode]);

  useEffect(() => {
    if (peekVisible) setPeekMounted(true);
    else if (!peekClosing) setPeekMounted(false);
  }, [peekVisible, peekClosing]);

  // Fade the panel in with a short drift from the edge, and the dim behind
  // it. A reversal midway starts from wherever both currently are.
  useLayoutEffect(() => {
    const panel = peekRef.current;
    const backdrop = peekBackdropRef.current;
    if (!peekRendered || !panel || !backdrop) {
      peekAnimation.current = null;
      return;
    }
    const hidden = { opacity: "0", transform: "translateX(-12px)" };
    const shown = { opacity: "1", transform: "none" };
    const running = peekAnimation.current;
    const from = running
      ? {
          opacity: getComputedStyle(panel).opacity,
          transform: getComputedStyle(panel).transform,
        }
      : peekClosing
        ? shown
        : hidden;
    const fromDim = running
      ? getComputedStyle(backdrop).opacity
      : peekClosing
        ? "1"
        : "0";
    running?.forEach((animation) => animation.cancel());
    peekAnimation.current = null;
    const reduceMotion = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    if (typeof panel.animate !== "function" || reduceMotion) {
      if (peekClosing) setPeekMounted(false);
      return;
    }
    const timing: KeyframeAnimationOptions = peekClosing
      ? {
          duration: 200,
          easing: "cubic-bezier(0.4, 0, 0.2, 1)",
          fill: "forwards",
        }
      : { duration: 240, easing: "cubic-bezier(0.16, 1, 0.3, 1)" };
    const fade = panel.animate([from, peekClosing ? hidden : shown], timing);
    const dim = backdrop.animate(
      [{ opacity: fromDim }, { opacity: peekClosing ? "0" : "1" }],
      timing,
    );
    const animations = [fade, dim];
    peekAnimation.current = animations;
    fade.onfinish = () => {
      if (peekAnimation.current !== animations) return;
      peekAnimation.current = null;
      if (peekClosing) setPeekMounted(false);
    };
  }, [peekRendered, peekClosing]);

  useEffect(() => {
    if (!peekMode) return;
    let closeTimer: number | undefined;
    const cancelClose = () => {
      window.clearTimeout(closeTimer);
      closeTimer = undefined;
    };
    const scheduleClose = () => {
      if (closeTimer !== undefined) return;
      closeTimer = window.setTimeout(() => {
        closeTimer = undefined;
        setPeekOpen(false);
      }, PEEK_CLOSE_DELAY);
    };
    const onPointerMove = (event: PointerEvent) => {
      const el = event.target instanceof Element ? event.target : null;
      const onTrigger =
        !!el?.closest("[data-sidebar-peek-trigger]") ||
        (event.clientX <= PEEK_EDGE && !el?.closest("[data-inset-title-bar]"));
      if (onTrigger) {
        cancelClose();
        setPeekOpen(true);
        return;
      }
      if (!peekOpenRef.current) return;
      // Menus opened from the panel keep it out, as does a drag under way.
      if (
        peekRef.current?.contains(el) ||
        el?.closest("[data-popover-side]") ||
        document.querySelector(PEEK_HOLDING_MENU) ||
        event.buttons !== 0
      ) {
        cancelClose();
        return;
      }
      scheduleClose();
    };
    const onPointerLeave = () => {
      if (peekOpenRef.current && !document.querySelector(PEEK_HOLDING_MENU))
        scheduleClose();
    };
    // A click anywhere else puts the sidebar away at once.
    const onPointerDown = (event: PointerEvent) => {
      const el = event.target instanceof Element ? event.target : null;
      if (
        peekRef.current?.contains(el) ||
        el?.closest("[data-sidebar-peek-trigger],[data-popover-side]")
      ) {
        return;
      }
      cancelClose();
      setPeekOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (!peekOpenRef.current) return;
      cancelClose();
      setPeekOpen(false);
    };
    window.addEventListener("pointermove", onPointerMove);
    document.documentElement.addEventListener("pointerleave", onPointerLeave);
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      cancelClose();
      window.removeEventListener("pointermove", onPointerMove);
      document.documentElement.removeEventListener(
        "pointerleave",
        onPointerLeave,
      );
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [peekMode]);

  useEffect(() => {
    if (!drawerVisible) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      setDrawerOpen(false);
    };
    // The rail's own shortcuts toggle the drawer, and menus opened from it
    // stay usable; anything else dismisses it.
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      const el = target instanceof Element ? target : null;
      if (drawerRef.current?.contains(el)) return;
      if (el?.closest("[data-compact-project-rail],[data-popover-side]")) {
        return;
      }
      setDrawerOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pointerdown", onPointerDown);
    };
  }, [drawerVisible]);

  return {
    drawerMode,
    drawerOpen,
    setDrawerOpen,
    drawerRef,
    drawerVisible,
    drawerClosing,
    drawerRendered,
    peekMode,
    peekOpen,
    setPeekOpen,
    peekRef,
    peekBackdropRef,
    peekVisible,
    peekClosing,
    peekRendered,
    panelOpen,
  };
}
