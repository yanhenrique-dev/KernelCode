import { useEffect, useState } from "react";
import {
  emptyPressure,
  samplePressure,
  type PressureState,
  type ResourceSample,
} from "../model/resourcePressure";
import { sampleResourceUsage } from "./resourcePressureApi";

/**
 * Local subscriptions keep resource sampling out of the workspace render loop.
 * The state starts empty and only grows after sustained pressure.
 */
export function useResourcePressureMonitor(
  onPressureChange?: (active: boolean) => void,
): PressureState {
  const [pressure, setPressure] = useState<PressureState>(emptyPressure);

  useEffect(() => {
    onPressureChange?.(pressure.active);
  }, [pressure.active, onPressureChange]);

  useEffect(() => {
    let alive = true;
    let timer = 0;
    let lastTick = performance.now();
    let stalls = 0;
    let lastPoll = lastTick;
    let state = emptyPressure();
    let polling = false;
    const tick = () => {
      const now = performance.now();
      if (document.hidden) {
        stalls = 0;
        lastPoll = now;
        state = { ...state, high: 0, low: 0 };
      } else {
        const delay = now - lastTick - 500;
        if (delay > 100) stalls += delay;
        if (!polling && now - lastPoll >= 3_000) {
          const stallShare = Math.min(1, stalls / (now - lastPoll));
          stalls = 0;
          lastPoll = now;
          polling = true;
          void sampleResourceUsage()
            .then((usage) => {
              if (!alive) return;
              const sample: ResourceSample = { ...usage, stallShare };
              state = samplePressure(state, sample, now);
              setPressure((previous) =>
                previous.active === state.active &&
                previous.reasons.join() === state.reasons.join() &&
                (!state.active ||
                  (previous.cpuPercent === state.cpuPercent &&
                    previous.memoryTotal === state.memoryTotal &&
                    previous.memoryAvailable === state.memoryAvailable))
                  ? previous
                  : state,
              );
            })
            .catch(() => {})
            .finally(() => {
              polling = false;
            });
        }
      }
      lastTick = now;
      timer = window.setTimeout(tick, 500);
    };
    timer = window.setTimeout(tick, 500);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, []);

  return pressure;
}
