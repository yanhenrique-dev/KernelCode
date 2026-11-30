import { useLayoutEffect, useRef, type RefObject } from "react";

const FOCUSABLE = [
  "a[href]",
  "area[href]",
  "button",
  "input",
  "select",
  "textarea",
  "iframe",
  "object",
  "embed",
  '[contenteditable]:not([contenteditable="false"])',
  "[tabindex]",
].join(",");

/** Visible, keyboard-reachable controls inside the dialog. */
function focusable(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) => {
      if (el.tabIndex < 0) return false;
      if (el.hasAttribute("disabled")) return false;
      if (el.getAttribute("aria-hidden") === "true") return false;
      if (el.closest("[inert]")) return false;
      if (el instanceof HTMLInputElement && el.type === "hidden") return false;
      return true;
    },
  );
}

/**
 * Keep keyboard focus inside a dialog and return it to the trigger on close.
 * Popovers opened from the dialog own their focus, so Tab there is left alone.
 */
export function useDialogFocus(containerRef: RefObject<HTMLElement | null>) {
  const restoreRef = useRef<HTMLElement | null>(null);
  if (restoreRef.current === null && typeof document !== "undefined") {
    restoreRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
  }

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const active = document.activeElement;
    if (
      !(active instanceof HTMLElement) ||
      active === container ||
      !container.contains(active)
    ) {
      const first =
        container.querySelector<HTMLElement>("[autofocus]") ??
        focusable(container)[0] ??
        container;
      first.focus({ preventScroll: true });
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Tab" || event.defaultPrevented) return;
      if (
        event.target instanceof Element &&
        event.target.closest("[data-dialog-popover]")
      )
        return;

      const items = focusable(container);
      if (items.length === 0) {
        event.preventDefault();
        container.focus({ preventScroll: true });
        return;
      }

      const first = items[0];
      const last = items[items.length - 1];
      const current = document.activeElement;
      if (!(current instanceof Node) || !container.contains(current)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus({ preventScroll: true });
        return;
      }
      if (event.shiftKey && (current === first || current === container)) {
        event.preventDefault();
        last.focus({ preventScroll: true });
      } else if (!event.shiftKey && current === last) {
        event.preventDefault();
        first.focus({ preventScroll: true });
      }
    };

    container.addEventListener("keydown", onKeyDown);
    return () => {
      container.removeEventListener("keydown", onKeyDown);
      const restore = restoreRef.current;
      if (restore?.isConnected && restore !== document.body) {
        restore.focus({ preventScroll: true });
      }
    };
  }, [containerRef]);
}
