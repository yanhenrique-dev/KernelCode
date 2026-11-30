import {
  useContext,
  useEffect,
  useLayoutEffect,
  useState,
  type RefObject,
} from "react";
import { TranscriptVisibility } from "./transcriptVisibility";

// Only a turn sent moments ago celebrates; reopening an old thread stays calm.
const FRESH_MS = 4000;

// Remounts (tab switches, transcript windowing) must not replay a burst. The
// set is capped so a long-lived window cannot grow without bound.
const MAX_REMEMBERED = 64;
const celebrated = new Set<string>();

function remember(blockId: string) {
  celebrated.add(blockId);
  if (celebrated.size <= MAX_REMEMBERED) return;
  const oldest = celebrated.values().next();
  if (!oldest.done) celebrated.delete(oldest.value);
}

/**
 * Decorative bursts stand down when the app or the system asks for less
 * motion. The stylesheet turns their animations off, so a mounted burst would
 * otherwise sit frozen on screen until its timer ends.
 */
import { motionIsReduced } from "../../../shared/lib/motion";

export { motionIsReduced };

export function shouldCelebrateTurn(
  blockId: string,
  startedAt: number | undefined,
  now: number,
  allowed = true,
): boolean {
  if (!allowed || startedAt == null || celebrated.has(blockId)) return false;
  const age = now - startedAt;
  return age >= 0 && age < FRESH_MS;
}

/** Whether a freshly sent turn's one-shot burst should be on screen now. */
export function useTurnCelebration(
  blockId: string,
  startedAt: number | undefined,
  durationMs: number,
): boolean {
  const visible = useContext(TranscriptVisibility);
  const [fresh] = useState(
    () =>
      visible &&
      !motionIsReduced() &&
      shouldCelebrateTurn(blockId, startedAt, Date.now()),
  );
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!fresh) return;
    remember(blockId);
    const timer = setTimeout(() => setDone(true), durationMs);
    return () => clearTimeout(timer);
  }, [blockId, fresh, durationMs]);

  return fresh && !done;
}

export type CelebrationBox = { width: number; height: number };

/** The bubble's size, read before paint so a burst can lay itself out. */
export function useCelebrationBox(
  ref: RefObject<HTMLElement | null>,
  active: boolean,
): CelebrationBox | null {
  const [box, setBox] = useState<CelebrationBox | null>(null);

  useLayoutEffect(() => {
    if (!active || !ref.current) return;
    const { width, height } = ref.current.getBoundingClientRect();
    setBox({ width, height });
  }, [active, ref]);

  return box;
}
