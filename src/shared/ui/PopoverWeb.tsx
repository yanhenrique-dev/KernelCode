import { createPortal } from "react-dom";
import { useContext, useEffect, useRef, type CSSProperties } from "react";
import { GlassBackdrop } from "./GlassBackdrop";
import { InDialog, type Props } from "./PopoverContract";
import { usePopoverExit } from "./PopoverExit";
import { anchorElement, dialogLayer } from "./PopoverGeometry";
import { usePopoverPlacement } from "./PopoverPlacement";

const FRAME = "isolate overflow-hidden border border-content/10 shadow-xl";

export function WebPopover({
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

  const { rendered, closing, lastChildren, requestDismiss } = usePopoverExit({
    open,
    controlled,
    frame,
    children,
    onDismiss,
  });
  const { position, anchorRef } = usePopoverPlacement({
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
  });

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
  }, [onDismiss, dismissOnEscape, ignore, rendered, requestDismiss, anchorRef]);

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
        {open ? children : lastChildren}
      </div>
    </div>,
    document.body,
  );
}
