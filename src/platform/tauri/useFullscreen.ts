import { getCurrentWindow } from "./window";
import { useCallback, useEffect, useState } from "react";

export type FullscreenControls = {
  fullscreen: boolean;
  toggle: () => void;
};

/**
 * Fullscreen for this window. Decorations are off, so the state also decides
 * which chrome the app drops: the menu bar and the window buttons.
 */
export function useFullscreen(): FullscreenControls {
  const [fullscreen, setFullscreen] = useState(false);

  useEffect(() => {
    let mounted = true;
    let latest = 0;
    let unlisten: (() => void) | undefined;

    try {
      const win = getCurrentWindow();
      const sync = async () => {
        const request = ++latest;
        try {
          const value = await win.isFullscreen();
          if (mounted && request === latest) setFullscreen(value);
        } catch {
          // A failed fullscreen probe leaves the last known state on screen.
        }
      };

      void sync();
      // The compositor answers a fullscreen request with a resize.
      void win
        .onResized(sync)
        .then((stop) => {
          if (!mounted) {
            stop();
            return;
          }
          unlisten = stop;
          // Cover a transition while the listener was being registered.
          void sync();
        })
        .catch(() => {});
    } catch {
      // No window yet: the state stays false until the first successful probe.
    }

    return () => {
      mounted = false;
      unlisten?.();
    };
  }, []);

  const toggle = useCallback(() => {
    try {
      const win = getCurrentWindow();
      void win
        .isFullscreen()
        .then((value) =>
          win.setFullscreen(!value).then(() => setFullscreen(!value)),
        )
        .catch(() => {});
    } catch {
      // Toggling a window that just closed is a no-op for the user.
    }
  }, []);

  return { fullscreen, toggle };
}
