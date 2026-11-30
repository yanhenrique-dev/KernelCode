import { useCallback, useEffect, useId, useRef, useState } from "react";

const PREVIEW_CLOSE_DELAY_MS = 120;

/**
 * The hover preview on a dense card. The anchor is the card itself, and the
 * close is delayed so the pointer can cross the gap into the preview.
 */
export function useSessionCardPreview(dense: boolean, dragging: boolean) {
  const anchorRef = useRef<HTMLDivElement>(null);
  const closeTimer = useRef<number | null>(null);
  const id = useId();
  const [open, setOpen] = useState(false);

  const cancelClose = useCallback(() => {
    if (closeTimer.current != null) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  }, []);

  const close = useCallback(() => {
    cancelClose();
    setOpen(false);
  }, [cancelClose]);

  const show = () => {
    cancelClose();
    if (dense && !dragging) setOpen(true);
  };

  const scheduleClose = () => {
    cancelClose();
    closeTimer.current = window.setTimeout(close, PREVIEW_CLOSE_DELAY_MS);
  };

  useEffect(() => cancelClose, [cancelClose]);

  return { anchorRef, id, open, show, close, scheduleClose, cancelClose };
}
