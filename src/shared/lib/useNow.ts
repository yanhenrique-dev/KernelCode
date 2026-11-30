import { useEffect, useState } from "react";

/**
 * Current time, refreshed every `intervalMs` while the window is visible and
 * focused. The interval stops when the app goes to the background: a clock
 * nobody can see should not keep waking the CPU.
 *
 * `enabled` pauses the clock for callers that only need it while their own
 * content is live (for example, a running agent).
 */
export function useNow(intervalMs = 1000, enabled = true): number {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!enabled) return;
    let timer: number | undefined;

    const tick = () => setNow(Date.now());
    const stop = () => {
      if (timer === undefined) return;
      window.clearInterval(timer);
      timer = undefined;
    };
    const start = () => {
      if (timer !== undefined || document.hidden) return;
      tick();
      timer = window.setInterval(tick, intervalMs);
    };
    const sync = () => {
      if (document.hidden) stop();
      else start();
    };

    start();
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("focus", sync);
    window.addEventListener("blur", stop);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("focus", sync);
      window.removeEventListener("blur", stop);
    };
  }, [intervalMs, enabled]);

  return now;
}
