import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from "react";
import {
  emitExplorerFilePointerDrag,
  setGrabbing,
  suppressTextSelection,
} from "../../../shared/lib/drag";

const DRAG_THRESHOLD_PX = 5;
const CLICK_SUPPRESSION_MS = 400;
const PREVIEW_EDGE_PX = 8;
const PREVIEW_GRAB_X = 12;
const PREVIEW_GRAB_Y = 13;

type Options = {
  onSelect: (path: string) => void;
};

/** Pointer-driven file drag: threshold, DOM preview, capture and drop emission. */
export function useFileDrag({ onSelect }: Options) {
  const dragCleanup = useRef<(() => void) | null>(null);
  const suppressClickUntil = useRef(0);

  const onFilePointerDown = (
    path: string,
    event: ReactPointerEvent<HTMLButtonElement>,
  ) => {
    if (event.button !== 0 || dragCleanup.current) return;
    const handle = event.currentTarget;
    const pointerId = event.pointerId;
    const startX = event.clientX;
    const startY = event.clientY;
    let lastX = startX;
    let lastY = startY;
    let active = false;
    let restoreSelection: (() => void) | undefined;
    let preview: HTMLDivElement | null = null;

    const movePreview = () => {
      if (!preview) return;
      const width = preview.offsetWidth;
      const height = preview.offsetHeight;
      const x = Math.min(
        Math.max(PREVIEW_EDGE_PX, lastX - PREVIEW_GRAB_X),
        Math.max(PREVIEW_EDGE_PX, window.innerWidth - width - PREVIEW_EDGE_PX),
      );
      const y = Math.min(
        Math.max(PREVIEW_EDGE_PX, lastY - PREVIEW_GRAB_Y),
        Math.max(PREVIEW_EDGE_PX, window.innerHeight - height - PREVIEW_EDGE_PX),
      );
      preview.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(
        y,
      )}px, 0)`;
    };

    const createPreview = () => {
      preview = document.createElement("div");
      preview.setAttribute("aria-hidden", "true");
      preview.classList.add("explorer-file-drag-preview");

      // Keep the useful identity of the row without dragging its full-width
      // layout, indentation spacer, selection state, or button behavior.
      const icon = handle.children.item(1)?.cloneNode(true);
      const label = handle.children.item(2)?.cloneNode(true);
      if (icon) preview.append(icon);
      if (label) preview.append(label);

      document.body.append(preview);
      movePreview();
    };

    const release = () => {
      delete handle.dataset.explorerDragging;
      preview?.remove();
      preview = null;
      document.documentElement.classList.remove("is-explorer-file-dragging");
      if (restoreSelection) {
        restoreSelection();
        restoreSelection = undefined;
        setGrabbing(false);
      }
      try {
        if (handle.hasPointerCapture(pointerId))
          handle.releasePointerCapture(pointerId);
      } catch {
        /* already released */
      }
    };

    const reset = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("blur", onCancel);
      release();
      if (active) emitExplorerFilePointerDrag({ type: "end", path });
      dragCleanup.current = null;
    };

    const activate = () => {
      active = true;
      onSelect(path);
      restoreSelection = suppressTextSelection();
      setGrabbing(true);
      createPreview();
      document.documentElement.classList.add("is-explorer-file-dragging");
      handle.dataset.explorerDragging = "true";
      try {
        handle.setPointerCapture(pointerId);
      } catch {
        /* window listeners still track the gesture */
      }
    };

    function onMove(moveEvent: PointerEvent) {
      if (moveEvent.pointerId !== pointerId) return;
      lastX = moveEvent.clientX;
      lastY = moveEvent.clientY;
      if (!active) {
        if (
          Math.hypot(lastX - startX, lastY - startY) < DRAG_THRESHOLD_PX
        )
          return;
        activate();
      }
      moveEvent.preventDefault();
      movePreview();
      emitExplorerFilePointerDrag({ type: "move", path, x: lastX, y: lastY });
    }

    function finish(commit: boolean, upEvent?: PointerEvent) {
      if (commit && upEvent) onMove(upEvent);
      if (active) {
        suppressClickUntil.current =
          performance.now() + CLICK_SUPPRESSION_MS;
        if (commit) {
          emitExplorerFilePointerDrag({
            type: "drop",
            path,
            x: lastX,
            y: lastY,
          });
        }
      }
      reset();
    }

    function onUp(upEvent: PointerEvent) {
      if (upEvent.pointerId === pointerId) finish(true, upEvent);
    }
    function onCancel() {
      finish(false);
    }
    function onKey(keyEvent: KeyboardEvent) {
      if (keyEvent.key !== "Escape") return;
      keyEvent.preventDefault();
      finish(false);
    }

    dragCleanup.current = onCancel;
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKey);
    window.addEventListener("blur", onCancel);
  };

  const consumeFileClick = () =>
    performance.now() < suppressClickUntil.current;

  useEffect(() => () => dragCleanup.current?.(), []);

  return { onFilePointerDown, consumeFileClick };
}
