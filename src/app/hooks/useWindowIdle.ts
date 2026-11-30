import { useEffect, useState } from "react";

/** A window left alone this long is idle, not working. */
const IDLE_MS = 5 * 60_000;

/**
 * Reports whether the window is hidden or the user has not touched it for
 * five minutes. Minimizing counts as leaving: the point is whether someone is
 * there, not just whether the app is running.
 *
 * Generic window-activity seam shared by presence-like consumers; it owns no
 * product state and sends nothing to a bridge.
 */
export function useWindowIdle(enabled: boolean): boolean {
  const [idle, setIdle] = useState(false);

  useEffect(() => {
    if (!enabled) {
      setIdle(false);
      return;
    }
    let timer: number | undefined;
    const clear = () => {
      if (timer !== undefined) window.clearTimeout(timer);
      timer = undefined;
    };
    const arm = () => {
      clear();
      setIdle(false);
      timer = window.setTimeout(() => setIdle(true), IDLE_MS);
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        clear();
        setIdle(true);
      } else {
        arm();
      }
    };
    const onBlur = () => {
      clear();
      setIdle(true);
    };
    window.addEventListener("pointerdown", arm, true);
    window.addEventListener("keydown", arm, true);
    window.addEventListener("focus", arm);
    window.addEventListener("blur", onBlur);
    document.addEventListener("visibilitychange", onVisibility);
    if (document.visibilityState === "hidden") setIdle(true);
    else arm();
    return () => {
      clear();
      window.removeEventListener("pointerdown", arm, true);
      window.removeEventListener("keydown", arm, true);
      window.removeEventListener("focus", arm);
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [enabled]);

  return idle;
}
