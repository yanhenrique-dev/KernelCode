import { useMemo, useRef, type CSSProperties } from "react";
import { useCelebrationBox, useTurnCelebration } from "./turnCelebration";

// Last mark's delay plus its flight through the bubble, with fade slack.
export const PLAN_BURST_MS = 2600;
const FIRST_STEP_MS = 220;
const STEP_GAP_MS = 160;
const STEP_RISE_MS = 1500;
const EMBER_COUNT = 4;
const CHECK_PATH = "M3.2 6.3 5.1 8.2 8.8 4.2";

/** Roomy bubbles get one mark per ~100px; a short prompt still gets two. */
export function planStepCount(width: number): number {
  return Math.max(2, Math.min(4, Math.ceil(width / 100)));
}

type PlanMark = {
  /** Percent of the bubble width. */
  x: number;
  delay: number;
  /** Sideways travel over the rise, so the marks do not read as columns. */
  drift: number;
};

type PlanEmber = {
  x: number;
  size: number;
  delay: number;
  duration: number;
  drift: number;
};

export type PlanBurst = {
  marks: PlanMark[];
  embers: PlanEmber[];
  /** Time from the first mark to the last one, used to place the embers. */
  spanMs: number;
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Lays out the one-shot plan burst: an even row of numbered marks, each with a
 * small side drift, and a few slow embers behind them. Randomness is injected
 * so the shape is testable and a re-render cannot reshuffle it.
 */
export function makePlanBurst(
  width: number,
  random: () => number = Math.random,
): PlanBurst {
  const count = planStepCount(width);
  const marks: PlanMark[] = Array.from({ length: count }, (_, index) => ({
    // Half-step insets keep edge marks clear of a clipped bubble corner.
    x: ((index + 0.5) / count) * 100,
    delay: FIRST_STEP_MS + index * STEP_GAP_MS,
    drift: (index % 2 === 0 ? -1 : 1) * (7 + (index % 3) * 2.5),
  }));
  const spanMs = (count - 1) * STEP_GAP_MS;
  const embers: PlanEmber[] = Array.from({ length: EMBER_COUNT }, (_, index) => ({
    x: clamp(((index + random()) / EMBER_COUNT) * 100, 6, 94),
    size: 2.4 + random() * 1.6,
    delay: FIRST_STEP_MS + 140 + random() * (spanMs + 300),
    duration: 900 + random() * 500,
    drift: (random() - 0.5) * 16,
  }));
  return { marks, embers, spanMs };
}

/**
 * Numbered plan marks tick off as they float up and out of a fresh turn.
 * Filled badges would cover the prompt while it is being read, so each mark
 * stays a light outline until it completes near the top edge.
 */
export function PlanStepsBurst({
  blockId,
  startedAt,
}: {
  blockId: string;
  startedAt?: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const active = useTurnCelebration(blockId, startedAt, PLAN_BURST_MS);
  const box = useCelebrationBox(ref, active);
  const burst = useMemo(
    () => (active && box ? makePlanBurst(box.width) : null),
    [active, box],
  );

  if (!active) return null;
  return (
    <span aria-hidden className="turn-halo-host" data-halo="plan">
      <span className="turn-halo" />
      <span ref={ref} className="plan-steps">
      {burst ? (
        <>
          {burst.marks.map((mark, index) => (
            <span
              key={index}
              className="plan-step"
              style={
                {
                  "--x": `${mark.x}%`,
                  "--delay": `${mark.delay}ms`,
                  "--duration": `${STEP_RISE_MS}ms`,
                  "--drift": `${mark.drift}px`,
                } as CSSProperties
              }
            >
              <span className="plan-step-dot">
                <span className="plan-step-number">{index + 1}</span>
                <svg viewBox="0 0 12 12" className="plan-step-check">
                  <path d={CHECK_PATH} />
                </svg>
                <span className="plan-step-ring" />
              </span>
            </span>
          ))}
          {burst.embers.map((ember, index) => (
            <span
              key={`ember-${index}`}
              className="plan-step-ember"
              style={
                {
                  "--x": `${ember.x}%`,
                  "--size": `${ember.size}px`,
                  "--delay": `${ember.delay}ms`,
                  "--duration": `${ember.duration}ms`,
                  "--drift": `${ember.drift}px`,
                } as CSSProperties
              }
            >
              <span className="plan-step-ember-glyph" />
            </span>
          ))}
        </>
      ) : null}
      </span>
    </span>
  );
}
