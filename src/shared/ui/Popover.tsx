import { NativePopupHost } from "./NativePopupHost";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
  type CSSProperties,
  type Ref,
} from "react";
import { createPortal } from "react-dom";
import { GlassBackdrop } from "./GlassBackdrop";
import { LAYER } from "../lib/layers";
import {
  placePopover,
  type AnchorRect,
  type PopoverAlign,
  type PopoverPosition,
  type PopoverSide,
} from "../lib/popover";

/**
 * A trigger element, a live ref to one, a rect already in viewport
 * coordinates, or a bare point for context menus.
 */
export type PopoverAnchor =
  | HTMLElement
  | { current: HTMLElement | null }
  | DOMRect
  | { x: number; y: number }
  | null;

export type PopoverDismissReason = "outside" | "escape";

type Props = Omit<ComponentPropsWithoutRef<"div">, "style"> & {
  anchor: PopoverAnchor;
  /**
   * Positions the surface against a larger container while `anchor` still
   * owns outside-click dismissal. The context meter uses it to sit in the
   * composer bar while its panel opens above the whole composer.
   */
  placementAnchor?: PopoverAnchor;
  side?: PopoverSide;
  align?: PopoverAlign;
  gap?: number;
  padding?: number;
  width?: number;
  minHeight?: number;
  maxHeight?: number;
  /** Viewport band covered by the window chrome; default 0. */
  topInset?: number;
  /** Defaults to true. Disable for intrinsic-height surfaces like context menus. */
  constrainHeight?: boolean;
  /** Defaults to `LAYER.popover`; a flyout off an open popover wants higher. */
  layer?: number;
  /** Drops the glass frame and keeps only placement and the content animation. */
  bare?: boolean;
  /** Corner radius of the glass frame. Defaults to `rounded-xl`. */
  rounded?: string;
  style?: CSSProperties;
  autoFocus?: boolean;
  /**
   * Controlled visibility. Keep the popover mounted and flip this to false to
   * animate it out in place. Without it the parent keeps the historical
   * conditional render; `Popover` then fades a snapshot of the frame as the
   * parent unmounts it.
   */
  open?: boolean;
  /** Wiring this in hands Popover the outside-click and Escape handling. */
  onDismiss?: (reason: PopoverDismissReason) => void;
  dismissOnEscape?: boolean;
  /** A pointer landing inside anything matching this selector is not outside. */
  ignore?: string;
  ref?: Ref<HTMLDivElement>;
};

/**
 * Set by a modal dialog, so popovers opened from its controls float above it
 * and Escape closes them rather than the dialog.
 */
export const InDialog = createContext(false);
InDialog.displayName = "InDialog";

/** Lifts a layer above the dialog it opened from, keeping submenus on top. */
function dialogLayer(layer: number | undefined, inDialog: boolean): number {
  if (!inDialog) return layer ?? LAYER.popover;
  if (layer != null && layer >= LAYER.dialog) return layer;
  return (
    LAYER.dialogPopover + Math.max(0, (layer ?? LAYER.popover) - LAYER.popover)
  );
}

const FRAME = "isolate overflow-hidden border border-content/10 shadow-xl";

/**
 * How long the fade-out runs before the frame leaves the DOM. Tests assert the
 * DOM right after a close and have no compositor, so they unmount at once;
 * `popoverExitTiming` lets the fade test opt into the real delay.
 */
export const popoverExitTiming = {
  ms: import.meta.env.MODE === "test" ? 0 : 180,
};

/** `HTMLElement` is absent when a test renders the tree on the server. */
function isElement(value: unknown): value is HTMLElement {
  return typeof HTMLElement !== "undefined" && value instanceof HTMLElement;
}

/** Reduced motion keeps the fade classes but leaves no reason to wait. */
function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function anchorElement(anchor: PopoverAnchor): HTMLElement | null {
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

function anchorRect(anchor: PopoverAnchor): AnchorRect | null {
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
function anchorKey(anchor: PopoverAnchor): unknown {
  if (!anchor || isElement(anchor) || "current" in anchor) {
    return anchor;
  }
  if ("width" in anchor) {
    return `${anchor.left}:${anchor.top}:${anchor.width}:${anchor.height}`;
  }
  return `${anchor.x}:${anchor.y}`;
}

function samePosition(a: PopoverPosition | null, b: PopoverPosition): boolean {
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

/**
 * A menu, dropdown, or flyout that escapes its pane: portalled to the body so
 * no local stacking context can paint over it, placed against its anchor with
 * viewport flipping, and animated in from the anchored edge.
 */
export function Popover(props: Props) {
  const host = useContext(NativePopupHost);
  return host ? (
    <NativePopover {...props} host={host} />
  ) : (
    <WebPopover {...props} />
  );
}

function NativePopover({
  host,
  children,
  className,
  maxHeight,
  onDismiss,
  ignore,
  ref,
  style,
  autoFocus,
  open = true,
  dismissOnEscape = true,
  ...props
}: Props & { host: HTMLElement }) {
  const surface = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (open && autoFocus) surface.current?.focus({ preventScroll: true });
  }, [autoFocus, open]);
  useEffect(() => {
    if (!onDismiss || !open) return;
    const key = (event: KeyboardEvent) => {
      if (!dismissOnEscape || event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      onDismiss("escape");
    };
    const outside = (event: PointerEvent) => {
      const target = event.target;
      if (
        !(target instanceof Element) ||
        surface.current?.contains(target) ||
        (ignore && target.closest(ignore))
      )
        return;
      onDismiss("outside");
    };
    window.addEventListener("keydown", key, true);
    window.addEventListener("pointerdown", outside);
    return () => {
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("pointerdown", outside);
    };
  }, [onDismiss, dismissOnEscape, ignore, open]);
  if (!open) return null;
  // These position the ordinary web popover; the OS positions this surface.
  const {
    anchor: _anchor,
    placementAnchor: _placementAnchor,
    side: _side,
    align: _align,
    gap: _gap,
    padding: _padding,
    width: _width,
    minHeight: _minHeight,
    topInset: _topInset,
    constrainHeight: _constrainHeight,
    layer: _layer,
    bare: _bare,
    rounded: _rounded,
    ...rest
  } = props;
  return createPortal(
    <div
      {...rest}
      ref={(el) => {
        surface.current = el;
        if (typeof ref === "function") ref(el);
        else if (ref) ref.current = el;
      }}
      style={{ maxHeight: maxHeight ?? 400, ...style }}
      className={`relative w-full outline-none ${className ?? ""}`}
    >
      {children}
    </div>,
    host,
  );
}

function WebPopover({
  anchor,
  placementAnchor,
  side = "bottom",
  align = "start",
  gap,
  padding,
  width,
  minHeight,
  maxHeight,
  topInset = 0,
  constrainHeight = true,
  layer: requestedLayer,
  bare = false,
  rounded = "rounded-xl",
  className,
  style,
  autoFocus = false,
  onDismiss,
  dismissOnEscape = true,
  ignore,
  open: openProp,
  ref,
  children,
  ...rest
}: Props) {
  const open = openProp ?? true;
  const controlled = openProp !== undefined;
  const inDialog = useContext(InDialog);
  const layer = dialogLayer(requestedLayer, inDialog);
  const frame = useRef<HTMLDivElement | null>(null);
  const surface = useRef<HTMLDivElement | null>(null);
  const [position, setPosition] = useState<PopoverPosition | null>(null);
  const anchorRef = useRef(anchor);
  anchorRef.current = anchor;
  const placementRef = useRef(placementAnchor);
  placementRef.current = placementAnchor;
  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;
  const key = anchorKey(placementAnchor ?? anchor);

  // Exit animation. A close the parent requested by flipping `open` (an item
  // was picked) and a close Popover detected itself (Escape, outside click)
  // share one timer: the frame stays mounted for the exit delay while the
  // fade runs, then leaves the DOM. The dismiss also tells the parent at
  // once, so `aria-expanded` and focus restore do not wait for the fade.
  const [shown, setShown] = useState(open);
  const [closing, setClosing] = useState(false);
  const shownRef = useRef(open);
  const closingRef = useRef(false);
  const dismissedRef = useRef(false);
  const exitRef = useRef<number | undefined>(undefined);
  // Render on the same pass `open` flips true, not one effect later: children
  // that measure themselves in useLayoutEffect need the DOM to exist then.
  // A dismiss keeps `open` true until the parent reacts, so `dismissedRef`
  // stops the frame from reappearing if the fade outruns that state change.
  const rendered = shown || (open && !dismissedRef.current);

  // A parent usually clears the data behind the content the moment it closes
  // (a menu object goes null). Keep the last children so the exit still has
  // something to fade instead of an empty frame.
  const lastChildren = useRef(children);
  useEffect(() => {
    if (open && children != null) lastChildren.current = children;
  }, [open, children]);

  const clearExit = useCallback(() => {
    if (exitRef.current !== undefined) {
      window.clearTimeout(exitRef.current);
      exitRef.current = undefined;
    }
  }, []);

  const finishExit = useCallback(() => {
    exitRef.current = undefined;
    closingRef.current = false;
    setClosing(false);
    shownRef.current = false;
    setShown(false);
  }, []);

  const startExit = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    if (popoverExitTiming.ms <= 0 || prefersReducedMotion()) {
      finishExit();
      return;
    }
    setClosing(true);
    exitRef.current = window.setTimeout(finishExit, popoverExitTiming.ms);
  }, [finishExit]);

  useEffect(() => {
    if (open) {
      clearExit();
      closingRef.current = false;
      dismissedRef.current = false;
      setClosing(false);
      shownRef.current = true;
      setShown(true);
      return;
    }
    if (!shownRef.current || closingRef.current) return;
    startExit();
  }, [open, clearExit, startExit]);

  useEffect(() => clearExit, [clearExit]);

  // Uncontrolled popovers are mounted by their parent only while open (the
  // wrapper components: ExplorerMenu, SearchableSelect, EmojiPicker, ...), so
  // `open` never flips and the timer above cannot run. Snapshot the frame as
  // React removes it and fade the snapshot instead. Tests assert the DOM right
  // after a close, so the snapshot only exists in the running app.
  useLayoutEffect(() => {
    if (controlled || popoverExitTiming.ms <= 0 || prefersReducedMotion()) {
      return;
    }
    return () => {
      // The frame is the node React is about to remove; read it now, not when
      // the effect was set up, which may predate the first render of it.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      const el = frame.current;
      if (!el || !el.isConnected) return;
      const ghost = el.cloneNode(true) as HTMLElement;
      for (const node of ghost.querySelectorAll("[id]")) {
        node.removeAttribute("id");
      }
      ghost.removeAttribute("id");
      ghost.removeAttribute("role");
      ghost.removeAttribute("aria-label");
      ghost.removeAttribute("aria-activedescendant");
      ghost.setAttribute("aria-hidden", "true");
      ghost.setAttribute("inert", "");
      ghost.style.pointerEvents = "none";
      document.body.appendChild(ghost);
      // cloneNode copies attributes, not live form state or scroll offsets.
      const fields = el.querySelectorAll<
        HTMLInputElement | HTMLTextAreaElement
      >("input, textarea");
      const fieldCopies = ghost.querySelectorAll<
        HTMLInputElement | HTMLTextAreaElement
      >("input, textarea");
      fields.forEach((field, index) => {
        const copy = fieldCopies[index];
        if (!copy) return;
        copy.value = field.value;
        if (
          field instanceof HTMLInputElement &&
          copy instanceof HTMLInputElement
        ) {
          copy.checked = field.checked;
        }
      });
      const nodes = el.querySelectorAll<HTMLElement>("*");
      const nodeCopies = ghost.querySelectorAll<HTMLElement>("*");
      nodes.forEach((node, index) => {
        if (!node.scrollTop && !node.scrollLeft) return;
        const copy = nodeCopies[index];
        if (!copy) return;
        copy.scrollTop = node.scrollTop;
        copy.scrollLeft = node.scrollLeft;
      });
      ghost.classList.add("popover-out");
      window.setTimeout(() => ghost.remove(), popoverExitTiming.ms);
    };
  }, [controlled]);

  // The parent owns the open state. Tell it immediately so `aria-expanded`
  // and focus restore on the dismiss, while the frame still runs its exit
  // fade. `finishExit` only hides the frame.
  const requestDismiss = useCallback(
    (reason: PopoverDismissReason) => {
      if (closingRef.current) return;
      dismissedRef.current = true;
      startExit();
      dismissRef.current?.(reason);
    },
    [startExit],
  );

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
  }, [place, rendered]);

  useEffect(() => {
    if (open && autoFocus) surface.current?.focus({ preventScroll: true });
  }, [autoFocus, open]);

  useEffect(() => {
    if (!onDismiss || !rendered) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (frame.current?.contains(target)) return;
      if (anchorElement(anchorRef.current)?.contains(target)) return;
      const el =
        target instanceof Element ? target : (target.parentElement ?? null);
      if (ignore && el?.closest(ignore)) return;
      requestDismiss("outside");
    };
    const onKey = (event: KeyboardEvent) => {
      if (!dismissOnEscape || event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      requestDismiss("escape");
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [onDismiss, dismissOnEscape, ignore, rendered, requestDismiss]);

  if (!rendered) return null;

  // The first pass measures the surface off to the side; the layout effect
  // lands it before the browser paints.
  const placed: CSSProperties = position
    ? {
        position: "fixed",
        left: position.left,
        top: position.top,
        bottom: position.bottom,
        width: position.width,
        ...(constrainHeight ? { maxHeight: position.maxHeight } : {}),
      }
    : {
        position: "fixed",
        left: 0,
        top: 0,
        width,
        ...(constrainHeight
          ? { maxHeight: maxHeight ?? "calc(100vh - 16px)" }
          : {}),
        visibility: "hidden",
      };

  // Keep the backdrop-filter on a stable frame. WebKit can briefly paint a
  // stale backdrop when the same composited element is transformed and then
  // invalidated by a child hover. Only this unblurred content layer moves.
  const frameInset = bare ? 0 : 2;
  const contentMaxHeight = constrainHeight
    ? position
      ? Math.max(0, position.maxHeight - frameInset)
      : maxHeight != null
        ? Math.max(0, maxHeight - frameInset)
        : `calc(100vh - ${16 + frameInset}px)`
    : undefined;

  return createPortal(
    <div
      ref={frame}
      data-popover-side={position?.side ?? side}
      data-dialog-popover={inDialog || undefined}
      style={{ ...placed, zIndex: layer }}
      className={[
        bare ? undefined : `${FRAME} ${rounded}`,
        closing ? "popover-out pointer-events-none" : undefined,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {bare ? null : <GlassBackdrop />}
      <div
        {...rest}
        ref={(el) => {
          surface.current = el;
          if (typeof ref === "function") ref(el);
          else if (ref) ref.current = el;
        }}
        data-popover-side={position?.side ?? side}
        style={{
          ...(contentMaxHeight != null ? { maxHeight: contentMaxHeight } : {}),
          ...style,
        }}
        className={`${position ? "popover-open " : ""}relative z-[1] outline-none ${className ?? ""}`}
      >
        {open ? children : lastChildren.current}
      </div>
    </div>,
    document.body,
  );
}
