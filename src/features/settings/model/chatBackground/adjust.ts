import type { NewThreadBackgroundEffect } from "../appearance";
import type { BackgroundAdjust } from "./config";

/** The adjustment values exactly as the worker and the CSS fallback use them. */
export type RenderAdjust = {
  blur: number;
  brightness: number;
  contrast: number;
  saturation: number;
  tint: { color: string; amount: number } | null;
  vignette: number;
  grain: number;
};

export const RENDER_ADJUST_DEFAULT: RenderAdjust = {
  blur: 0,
  brightness: 1,
  contrast: 1,
  saturation: 1,
  tint: null,
  vignette: 0,
  grain: 0,
};

const HEX = /^#[0-9a-f]{6}$/i;

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function number(value: unknown, fallback: number) {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

export function normalizeRenderAdjust(
  value?: BackgroundAdjust | RenderAdjust | null,
): RenderAdjust {
  if (!value) return RENDER_ADJUST_DEFAULT;
  const tint =
    value.tint && HEX.test(value.tint.color)
      ? {
          color: value.tint.color.toLowerCase(),
          amount: clamp(number(value.tint.amount, 0), 0, 1),
        }
      : null;
  return {
    blur: clamp(number(value.blur, 0), 0, 40),
    brightness: clamp(number(value.brightness, 1), 0.5, 1.5),
    contrast: clamp(number(value.contrast, 1), 0.5, 1.5),
    saturation: clamp(number(value.saturation, 1), 0, 2),
    tint,
    vignette: clamp(number(value.vignette, 0), 0, 1),
    grain: clamp(number(value.grain, 0), 0, 1),
  };
}

export function isDefaultRenderAdjust(
  value?: BackgroundAdjust | RenderAdjust | null,
): boolean {
  const adjust = normalizeRenderAdjust(value);
  return (
    adjust.blur === 0 &&
    adjust.brightness === 1 &&
    adjust.contrast === 1 &&
    adjust.saturation === 1 &&
    (adjust.tint === null || adjust.tint.amount === 0) &&
    adjust.vignette === 0 &&
    adjust.grain === 0
  );
}

/** Stable key used by both caches; field order never changes. */
export function renderAdjustKey(
  value?: BackgroundAdjust | RenderAdjust | null,
): string {
  const adjust = normalizeRenderAdjust(value);
  return [
    adjust.blur,
    adjust.brightness,
    adjust.contrast,
    adjust.saturation,
    adjust.tint ? `${adjust.tint.color}@${adjust.tint.amount}` : "none",
    adjust.vignette,
    adjust.grain,
  ].join(":");
}

function rgba(color: string, alpha: number) {
  return `rgb(${Number.parseInt(color.slice(1, 3), 16)} ${Number.parseInt(
    color.slice(3, 5),
    16,
  )} ${Number.parseInt(color.slice(5, 7), 16)} / ${alpha})`;
}

/** CSS fallback used only when the original image bypasses the worker. */
export function cssAdjustProperties(
  value?: BackgroundAdjust | RenderAdjust | null,
): Record<string, string> {
  const adjust = normalizeRenderAdjust(value);
  const filter = isDefaultRenderAdjust(adjust)
    ? "none"
    : `blur(${adjust.blur}px) brightness(${adjust.brightness}) contrast(${adjust.contrast}) saturate(${adjust.saturation})`;
  return {
    "--chat-background-filter": filter,
    "--chat-background-tint": adjust.tint?.color ?? "#000000",
    "--chat-background-tint-opacity": String(adjust.tint?.amount ?? 0),
    "--chat-background-tint-fill":
      adjust.tint && adjust.tint.amount > 0
        ? rgba(adjust.tint.color, adjust.tint.amount)
        : "transparent",
    "--chat-background-vignette": String(adjust.vignette),
    "--chat-background-grain": String(adjust.grain),
  };
}

/**
 * Pixel effects already carry the adjustments in the rendered image, so the
 * CSS fallback must stay neutral or the image would be adjusted twice.
 */
export function cssAdjustPropertiesForEffect(
  effect: NewThreadBackgroundEffect,
  value?: BackgroundAdjust | RenderAdjust | null,
): Record<string, string> {
  return cssAdjustProperties(
    isPixelBackgroundEffect(effect) ? RENDER_ADJUST_DEFAULT : value,
  );
}

/** The stored shape: an absent tint means no tint. */
export function toBackgroundAdjust(
  value?: BackgroundAdjust | RenderAdjust | null,
): BackgroundAdjust {
  const adjust = normalizeRenderAdjust(value);
  return {
    blur: adjust.blur,
    brightness: adjust.brightness,
    contrast: adjust.contrast,
    saturation: adjust.saturation,
    tint: adjust.tint && adjust.tint.amount > 0 ? adjust.tint : undefined,
    vignette: adjust.vignette,
    grain: adjust.grain,
  };
}

export function isPixelBackgroundEffect(
  effect: NewThreadBackgroundEffect,
): boolean {
  return (
    effect === "dither" ||
    effect === "ascii" ||
    effect === "halftone" ||
    effect === "scanlines"
  );
}
