import { createPortal } from "react-dom";
import { useEffect, useRef } from "react";
import type { Props } from "./PopoverContract";

export function NativePopover({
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
