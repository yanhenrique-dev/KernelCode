import { defineNumberPref } from "./prefFactory";
import { applyWebviewZoom } from "./uiScaleBridge";

const UI_SCALE_KEY = "kernelcode.uiScale";

export const UI_SCALE_DEFAULT = 1;
export const UI_SCALE_MIN = 0.5;
export const UI_SCALE_MAX = 2;
export const UI_SCALE_STEP = 0.1;
export const UI_SCALE_PERCENTS = Array.from(
  { length: Math.round((UI_SCALE_MAX - UI_SCALE_MIN) / UI_SCALE_STEP) + 1 },
  (_, i) => Math.round((UI_SCALE_MIN + i * UI_SCALE_STEP) * 100),
);

/** Fired on `window` whenever the UI scale changes (detail: number). */
const UI_SCALE_CHANGE_EVENT = "kernelcode:uiscalechange";

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function roundStep(value: number) {
  return Math.round(value * 10) / 10;
}

export function normalizeUiScale(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed)) return UI_SCALE_DEFAULT;
  return roundStep(clamp(parsed, UI_SCALE_MIN, UI_SCALE_MAX));
}

const uiScale = defineNumberPref({
  key: UI_SCALE_KEY,
  default: UI_SCALE_DEFAULT,
  event: UI_SCALE_CHANGE_EVENT,
  normalize: normalizeUiScale,
  // `applyUiScale` emits after zooming, so saving stays quiet.
  emitOnSave: false,
});

/** Persist first: `applyUiScale` dispatches synchronously, so listeners that
 * read the store must already see the new value. */
export const loadUiScale = uiScale.load;
export const saveUiScale = uiScale.save;

/**
 * App-wide scaling via the native webview zoom (Chromium page zoom /
 * WebView2 zoom), so menu anchors, drag-resize deltas, and terminal layout —
 * all computed from getBoundingClientRect / clientX — stay consistent.
 * Outside Tauri (plain `vite dev` in a browser) it falls back to CSS zoom.
 */
export async function applyUiScale(value: number): Promise<number> {
  const next = normalizeUiScale(value);
  try {
    await applyWebviewZoom(next);
    document.documentElement.style.removeProperty("zoom");
  } catch {
    // No Tauri runtime (browser dev): fall back to CSS zoom.
    document.documentElement.style.setProperty("zoom", String(next));
  }
  uiScale.emit(next);
  return next;
}

export function zoomInUiScale(current: number = loadUiScale()): number {
  return normalizeUiScale(current + UI_SCALE_STEP);
}

export function zoomOutUiScale(current: number = loadUiScale()): number {
  return normalizeUiScale(current - UI_SCALE_STEP);
}

/**
 * Ctrl + +, -, 0 — the browser-standard zoom keys. `+` arrives as `=`
 * (unshifted) or `+` (shifted) depending on layout; `-` arrives as `-`
 * (unshifted) or `_` (shifted). Numpad keys report via `code`.
 */
export function uiScaleCommand(e: {
  key: string;
  code: string;
}): "zoom-in" | "zoom-out" | "zoom-reset" | null {
  if (e.code === "NumpadAdd" || e.key === "+" || e.key === "=")
    return "zoom-in";
  if (e.code === "NumpadSubtract" || e.key === "-" || e.key === "_") {
    return "zoom-out";
  }
  if (e.code === "Numpad0" || e.key === "0") return "zoom-reset";
  return null;
}

export const subscribeUiScale = uiScale.subscribe;
