import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import type { PopoverDismissReason } from "./PopoverContract";
import { popoverExitTiming } from "./PopoverContract";
import { prefersReducedMotion } from "./PopoverGeometry";

type ExitOptions = {
  open: boolean;
  controlled: boolean;
  frame: RefObject<HTMLDivElement | null>;
  children: ReactNode;
  onDismiss?: (reason: PopoverDismissReason) => void;
};

export function usePopoverExit({
  open,
  controlled,
  frame,
  children,
  onDismiss,
}: ExitOptions) {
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
  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;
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
  }, [controlled, frame]);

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

  return {
    rendered,
    closing,
    lastChildren: lastChildren.current,
    requestDismiss,
  };
}
