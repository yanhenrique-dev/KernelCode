import { useCallback, useEffect, useRef } from "react";

/**
 * How long the reader stays back at the end before the history they paged in
 * above unmounts. Each turn retains its DOM, fibers and markdown output.
 */
export const HISTORY_TRIM_DELAY_MS = 2_000;

/**
 * The transcript trims paged-in history after the reader has settled back at
 * the end. The callback is held in a ref because the history engine owns it,
 * while the engine's scroll callbacks own the schedule/cancel pair.
 */
export function useAgentTranscriptTrim() {
  const historyTrimTimer = useRef(0);
  const trimHistoryRef = useRef(() => {});
  const scheduleHistoryTrim = useCallback(() => {
    clearTimeout(historyTrimTimer.current);
    historyTrimTimer.current = window.setTimeout(
      () => trimHistoryRef.current(),
      HISTORY_TRIM_DELAY_MS,
    );
  }, []);
  const cancelHistoryTrim = useCallback(() => {
    clearTimeout(historyTrimTimer.current);
  }, []);
  useEffect(() => () => clearTimeout(historyTrimTimer.current), []);

  return { trimHistoryRef, scheduleHistoryTrim, cancelHistoryTrim };
}
