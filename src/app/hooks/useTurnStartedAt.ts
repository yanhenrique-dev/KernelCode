import { useEffect, useState } from "react";
import type { Session } from "../../features/sessions/model/session";

type TurnClock = { key: string; startedAt: number };

/**
 * Start of the in-flight user turn, in Unix ms. The clock is frozen for the
 * life of that turn: streamed events re-render the hook many times, and a
 * moving timestamp makes Discord restart its elapsed counter. When the turn
 * ends (or the window goes idle) there is no reading, so a finished turn
 * cannot keep an old counter (the regression fixed in 0.20.54).
 *
 * The freeze lives in state and is written from an effect: a ref written
 * during render would survive a render React discards, and Date.now() in the
 * render phase makes the output depend on wall-clock time.
 */
export function useTurnStartedAt(sessions: readonly Session[]): {
  startedAt?: number;
  pending: boolean;
} {
  const [clock, setClock] = useState<TurnClock | null>(null);
  let ownerKey: string | undefined;
  let ownerStart: number | undefined;
  for (const session of sessions) {
    if (!session.busy) continue;
    for (let index = session.blocks.length - 1; index >= 0; index -= 1) {
      const block = session.blocks[index];
      if (block.role !== "user") continue;
      const startedAt = block.startedAt;
      if (typeof startedAt === "number" && startedAt > 0) {
        if (ownerStart === undefined || startedAt > ownerStart) {
          ownerKey = `${session.id}:${block.id}`;
          ownerStart = startedAt;
        }
        break;
      }
      // A steer message has only `sentAt`; keep looking for this turn's start.
    }
  }

  useEffect(() => {
    setClock((current) => {
      if (ownerKey === undefined || ownerStart === undefined) {
        return current === null ? current : null;
      }
      if (current?.key === ownerKey) return current;
      return { key: ownerKey, startedAt: Math.min(ownerStart, Date.now()) };
    });
  }, [ownerKey, ownerStart]);

  const startedAt =
    ownerKey !== undefined && clock?.key === ownerKey
      ? clock.startedAt
      : undefined;
  // The first render of a turn has no frozen clock yet; hold the payload until
  // the effect stores it instead of sending a timestamp-less activity.
  return {
    startedAt,
    pending: ownerKey !== undefined && startedAt === undefined,
  };
}
