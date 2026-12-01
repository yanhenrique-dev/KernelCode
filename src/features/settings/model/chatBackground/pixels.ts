import type { NewThreadBackgroundEffect } from "../appearance";
import {
  isDefaultRenderAdjust,
  normalizeRenderAdjust,
  type RenderAdjust,
} from "./adjust";
import { normalizeEffectParams } from "./effectParams";
import { adjustedPixels } from "./pixelsAdjust";
import {
  asciiPixels,
  ditherPixels,
  halftonePixels,
  nonePixels,
  scanlinePixels,
} from "./pixelsEffects";
import { finishPixels } from "./pixelsFinish";
import {
  lumaOf,
  NEVER_CANCELLED,
  type PixelSource,
  type RenderToken,
} from "./pixelsCore";

export {
  NEVER_CANCELLED,
  lumaOf,
  type PixelSource,
  type RenderToken,
} from "./pixelsCore";

/**
 * Fixed order: adjustments, effect, vignette, grain. The source is never
 * mutated, so the original pixels stay available for the next render.
 */
export async function renderPixels(
  source: PixelSource,
  effect: NewThreadBackgroundEffect,
  light: boolean,
  value: RenderAdjust | null | undefined,
  token: RenderToken = NEVER_CANCELLED,
  params?: Record<string, number | string> | null,
): Promise<Uint8ClampedArray | null> {
  const adjust = normalizeRenderAdjust(value);
  const effectParams = normalizeEffectParams(effect, params);
  let working = source;
  if (!isDefaultRenderAdjust(adjust)) {
    const pixels = await adjustedPixels(source, adjust, token);
    if (!pixels) return null;
    working = {
      width: source.width,
      height: source.height,
      pixels,
      luma: lumaOf(pixels),
    };
  }
  let output: Uint8ClampedArray | null;
  if (effect === "none") output = nonePixels(working);
  else if (effect === "dither")
    output = await ditherPixels(working, token, effectParams);
  else if (effect === "ascii")
    output = await asciiPixels(working, light, token, effectParams);
  else if (effect === "halftone")
    output = await halftonePixels(working, light, token, effectParams);
  else if (effect === "scanlines")
    output = await scanlinePixels(working, light, token, effectParams);
  else output = nonePixels(working);
  if (!output) return null;
  return finishPixels(output, working.width, working.height, adjust, token);
}
