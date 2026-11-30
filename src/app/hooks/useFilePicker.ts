import { useCallback, useRef, useState } from "react";

/**
 * Quick-open / command-palette overlay state.
 *
 * The reset token remounts `FilePicker` so a repeated open starts from the
 * requested query. The ref is refreshed during render for shortcuts and the
 * archive guard, which must not re-register their listeners on every open.
 */
export function useFilePicker() {
  const [open, setOpen] = useState(false);
  const [initialQuery, setInitialQuery] = useState("");
  const [resetToken, setResetToken] = useState(0);
  const openRef = useRef(open);
  openRef.current = open;

  const openFilePicker = useCallback((query = "") => {
    setInitialQuery(query);
    setResetToken((token) => token + 1);
    setOpen(true);
  }, []);

  const closeFilePicker = useCallback(() => setOpen(false), []);

  return {
    open,
    openRef,
    initialQuery,
    resetToken,
    openFilePicker,
    closeFilePicker,
  };
}
