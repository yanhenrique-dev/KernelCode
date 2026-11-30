import { useCallback, useEffect, useRef } from "react";

const SESSION_PREFETCH_DELAY_MS = 120;

/**
 * Warms a session's transcript after a short hover, or at once while the
 * pointer is pressed, so opening it does not wait on the load.
 */
export function useSessionCardPrefetch(
  sessionId: string,
  onPrefetch?: (sessionId: string) => void,
) {
  const timer = useRef<number | null>(null);

  const cancel = useCallback(() => {
    if (timer.current == null) return;
    window.clearTimeout(timer.current);
    timer.current = null;
  }, []);

  const prefetchNow = () => {
    cancel();
    onPrefetch?.(sessionId);
  };

  const schedule = () => {
    if (!onPrefetch || timer.current != null) return;
    timer.current = window.setTimeout(() => {
      timer.current = null;
      onPrefetch(sessionId);
    }, SESSION_PREFETCH_DELAY_MS);
  };

  useEffect(() => {
    return () => cancel();
  }, [cancel, onPrefetch, sessionId]);

  return { schedule, cancel, prefetchNow };
}
