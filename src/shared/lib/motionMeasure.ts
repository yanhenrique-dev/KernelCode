/**
 * DEV/benchmark-only frame meter for pane motion.
 *
 * It stays inert unless `kernelcode.measureMotion` is set to `1`/`true` in
 * localStorage. Layer geometry sampling is a second switch,
 * `kernelcode.measureMotionLayers`,
 * because reading rects every frame perturbs the measurement.
 */

import { logInfo } from "./log";

export type MotionRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type MotionLayerPane = {
  id: string;
  leaving: boolean;
  pane: MotionRect;
  backgrounds: { className: string; rect: MotionRect }[];
};

export type MotionLayerFrame = {
  t: number;
  panes: MotionLayerPane[];
};

export type MotionMeasureSummary = {
  kind: string;
  plannedDurationMs: number;
  actualDurationMs: number;
  startDelayMs: number;
  frames: number;
  fps: number;
  intervals: {
    meanMs: number;
    medianMs: number;
    p95Ms: number;
    maxMs: number;
  };
  framesOver20Ms: number;
  framesOver33Ms: number;
  framesOver50Ms: number;
  over20Ratio: number;
  over33Ratio: number;
  /** Per-frame intervals, kept for pooled percentile analysis in the lab. */
  rawIntervalsMs: number[];
  detail: Record<string, unknown>;
  layers?: MotionLayerFrame[];
};

export type MotionMeasureOptions = {
  kind: string;
  plannedDuration: number;
  detail?: Record<string, unknown>;
  /**
   * Extra frames kept after `stop()` so the end-of-slide layout (for example,
   * releasing a pinned neighbour) lands inside the sample. Defaults to 0.
   */
  settleFrames?: number;
};

const MEASURE_KEY = "kernelcode.measureMotion";
const LAYERS_KEY = "kernelcode.measureMotionLayers";
const HISTORY_LIMIT = 200;
const EVENT_NAME = "kernelcode:motion-measure";

declare global {
  interface Window {
    __kernelcodeMotion?: MotionMeasureSummary[];
  }
}

function readSwitch(key: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    const value = window.localStorage.getItem(key);
    return value === "1" || value === "true";
  } catch {
    return false;
  }
}

export function motionMeasureEnabled(): boolean {
  return readSwitch(MEASURE_KEY);
}

export function motionLayerSamplingEnabled(): boolean {
  return readSwitch(LAYERS_KEY);
}

function round(value: number, digits = 2): number {
  if (!Number.isFinite(value)) return 0;
  const scale = 10 ** digits;
  return Math.round(value * scale) / scale;
}

function percentile(values: readonly number[], ratio: number): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const position = (sorted.length - 1) * ratio;
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  if (lower === upper) return sorted[lower];
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower);
}

function rectOf(element: Element): MotionRect {
  const rect = element.getBoundingClientRect();
  return {
    x: round(rect.x),
    y: round(rect.y),
    width: round(rect.width),
    height: round(rect.height),
  };
}

function sampleLayers(t: number): MotionLayerFrame | null {
  const tree = document.querySelector<HTMLElement>("[data-pane-sliding]");
  if (!tree) return null;
  const panes: MotionLayerPane[] = [];
  for (const child of tree.children) {
    if (!(child instanceof HTMLElement) || !child.dataset.paneId) continue;
    const backgrounds: { className: string; rect: MotionRect }[] = [];
    for (const background of child.querySelectorAll<HTMLElement>(
      ".chat-background-layer, .gradient-blur-background",
    )) {
      backgrounds.push({
        className: background.className,
        rect: rectOf(background),
      });
    }
    panes.push({
      id: child.dataset.paneId,
      leaving: child.hasAttribute("data-pane-leaving"),
      pane: rectOf(child),
      backgrounds,
    });
  }
  return { t: round(t), panes };
}

function summarize(
  kind: string,
  plannedDurationMs: number,
  detail: Record<string, unknown>,
  startedAt: number,
  endedAt: number,
  stamps: readonly number[],
  layers: readonly MotionLayerFrame[],
): MotionMeasureSummary {
  const intervals: number[] = [];
  let previous = startedAt;
  for (const stamp of stamps) {
    intervals.push(Math.max(0, stamp - previous));
    previous = stamp;
  }
  const actualDurationMs = Math.max(0, endedAt - startedAt);
  const clean = intervals.filter((value) => value > 0 && value < 2000);
  const framesOver20Ms = clean.filter((value) => value > 20).length;
  const framesOver33Ms = clean.filter((value) => value > 33).length;
  const framesOver50Ms = clean.filter((value) => value > 50).length;
  const durationSeconds = actualDurationMs / 1000;
  return {
    kind,
    plannedDurationMs: round(plannedDurationMs),
    actualDurationMs: round(actualDurationMs),
    startDelayMs: round(intervals[0] ?? 0),
    frames: clean.length,
    fps: round(durationSeconds > 0 ? clean.length / durationSeconds : 0),
    intervals: {
      meanMs: round(
        clean.length
          ? clean.reduce((sum, value) => sum + value, 0) / clean.length
          : 0,
      ),
      medianMs: round(percentile(clean, 0.5)),
      p95Ms: round(percentile(clean, 0.95)),
      maxMs: round(clean.length ? Math.max(...clean) : 0),
    },
    framesOver20Ms,
    framesOver33Ms,
    framesOver50Ms,
    over20Ratio: round(clean.length ? framesOver20Ms / clean.length : 0, 3),
    over33Ratio: round(clean.length ? framesOver33Ms / clean.length : 0, 3),
    rawIntervalsMs: clean.map((value) => round(value)),
    detail,
    ...(layers.length ? { layers: [...layers] } : {}),
  };
}

function publish(summary: MotionMeasureSummary) {
  const history = (window.__kernelcodeMotion ??= []);
  history.push(summary);
  if (history.length > HISTORY_LIMIT)
    history.splice(0, history.length - HISTORY_LIMIT);
  logInfo(
    `[motion] ${summary.kind} planned=${summary.plannedDurationMs}ms actual=${summary.actualDurationMs}ms frames=${summary.frames} median=${summary.intervals.medianMs}ms p95=${summary.intervals.p95Ms}ms max=${summary.intervals.maxMs}ms >20=${summary.framesOver20Ms} >33=${summary.framesOver33Ms}`,
  );
  window.dispatchEvent(
    new CustomEvent<MotionMeasureSummary>(EVENT_NAME, { detail: summary }),
  );
}

/**
 * Starts sampling on the next animation frame. The returned stop function
 * is idempotent and records exactly one sample.
 */
export function startMotionMeasure(
  options: MotionMeasureOptions,
): () => void {
  if (!motionMeasureEnabled() || typeof window === "undefined")
    return () => {};
  const detail = options.detail ?? {};
  const sampleLayersEnabled = motionLayerSamplingEnabled();
  const startedAt = performance.now();
  const stamps: number[] = [];
  const layers: MotionLayerFrame[] = [];
  let running = true;
  let stopRequested = false;
  const requestedSettleFrames = options.settleFrames ?? 0;
  let settleFrames = Number.isFinite(requestedSettleFrames)
    ? Math.max(0, Math.floor(requestedSettleFrames))
    : 0;
  let frame = 0;

  const finalize = (endedAt: number) => {
    if (!running) return;
    running = false;
    if (frame) cancelAnimationFrame(frame);
    try {
      publish(
        summarize(
          options.kind,
          options.plannedDuration,
          detail,
          startedAt,
          endedAt,
          stamps,
          layers,
        ),
      );
    } catch {
      /* instrumentation must never break the slide */
    }
  };

  const tick = (now: number) => {
    if (!running) return;
    stamps.push(now);
    if (sampleLayersEnabled) {
      try {
        const sample = sampleLayers(now - startedAt);
        if (sample) layers.push(sample);
      } catch {
        /* instrumentation must never break the slide */
      }
    }
    if (stopRequested) {
      if (settleFrames <= 0) {
        finalize(now);
        return;
      }
      settleFrames -= 1;
      if (settleFrames <= 0) {
        finalize(now);
        return;
      }
    }
    frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);

  return () => {
    if (!running || stopRequested) return;
    stopRequested = true;
    if (settleFrames <= 0) finalize(performance.now());
  };
}
