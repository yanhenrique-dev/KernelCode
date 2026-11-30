import type { NewThreadBackgroundEffect } from "../appearance";
import {
  isDefaultRenderAdjust,
  normalizeRenderAdjust,
  type RenderAdjust,
} from "./adjust";
import {
  normalizeEffectParams,
  type EffectParams,
} from "./effectParams";

export type PixelSource = {
  width: number;
  height: number;
  pixels: Uint8ClampedArray;
  luma: Uint8Array;
};

export type RenderToken = {
  readonly cancelled: boolean;
  checkpoint: () => Promise<void>;
};

export const NEVER_CANCELLED: RenderToken = {
  cancelled: false,
  checkpoint: async () => {},
};

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

/** Cancellation is cooperative: the worker only checks every 32 rows. */
async function cancelledAt(token: RenderToken, row: number) {
  if (token.cancelled) return true;
  if (row % 32 !== 0) return false;
  await token.checkpoint();
  return token.cancelled;
}

export function lumaOf(pixels: Uint8ClampedArray, length = pixels.length): Uint8Array {
  const luma = new Uint8Array(length / 4);
  for (let pixel = 0; pixel < luma.length; pixel += 1) {
    const offset = pixel * 4;
    luma[pixel] = Math.round(
      pixels[offset] * 0.2126 +
        pixels[offset + 1] * 0.7152 +
        pixels[offset + 2] * 0.0722,
    );
  }
  return luma;
}

function coverIndex(source: PixelSource, x: number, y: number) {
  const sourceX = Math.max(0, Math.min(source.width - 1, Math.floor(x)));
  const sourceY = Math.max(0, Math.min(source.height - 1, Math.floor(y)));
  return sourceY * source.width + sourceX;
}

function sampleCover(source: PixelSource, x: number, y: number) {
  return source.luma[coverIndex(source, x, y)];
}

function ditherColor(
  r: number,
  g: number,
  b: number,
  a: number,
  cell: number,
  threshold: number,
) {
  const peak = Math.max(r, g, b);
  const bright = peak / 255 > (cell + threshold) / 16;
  const gain = bright ? 255 / Math.max(peak, 1) : 0.08;
  return [
    Math.round(r * gain),
    Math.round(g * gain),
    Math.round(b * gain),
    a,
  ] as const;
}

function nonePixels(source: PixelSource) {
  return new Uint8ClampedArray(source.pixels);
}

async function ditherPixels(
  source: PixelSource,
  token: RenderToken,
  params: EffectParams,
) {
  const bayer = [
    [0, 8, 2, 10],
    [12, 4, 14, 6],
    [3, 11, 1, 9],
    [15, 7, 13, 5],
  ];
  const scale = Math.round(params.scale);
  const threshold = params.threshold;
  const output = new Uint8ClampedArray(source.pixels.length);
  for (let y = 0; y < source.height; y += scale) {
    if (await cancelledAt(token, y)) return null;
    for (let x = 0; x < source.width; x += scale) {
      const sx = Math.min(x + Math.floor(scale / 2), source.width - 1);
      const sy = Math.min(y + Math.floor(scale / 2), source.height - 1);
      const base = coverIndex(source, sx, sy) * 4;
      const color = ditherColor(
        source.pixels[base],
        source.pixels[base + 1],
        source.pixels[base + 2],
        source.pixels[base + 3],
        bayer[Math.floor(y / scale) % 4][Math.floor(x / scale) % 4],
        threshold,
      );
      for (let dy = 0; dy < Math.min(scale, source.height - y); dy += 1) {
        for (let dx = 0; dx < Math.min(scale, source.width - x); dx += 1) {
          output.set(color, ((y + dy) * source.width + x + dx) * 4);
        }
      }
    }
  }
  return output;
}

async function asciiPixels(
  source: PixelSource,
  light: boolean,
  token: RenderToken,
  params: EffectParams,
) {
  const glyphs = [
    [0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 4, 0],
    [0, 4, 0, 0, 4, 0, 0],
    [0, 0, 0, 14, 0, 0, 0],
    [0, 0, 14, 0, 14, 0, 0],
    [0, 4, 4, 31, 4, 4, 0],
    [0, 21, 14, 31, 14, 21, 0],
    [10, 10, 31, 10, 31, 10, 10],
    [17, 2, 4, 4, 8, 16, 17],
    [14, 17, 23, 21, 23, 16, 14],
  ];
  const cell = Math.round(params.cell);
  const cellHeight = Math.max(8, Math.round((cell * 4) / 3));
  const inkColumns = cell - 1;
  const inkRows = cellHeight - 1;
  const output = new Uint8ClampedArray(source.pixels.length);
  const paper = light ? 255 : 0;
  for (let y = 0; y < source.height; y += 1) {
    if (await cancelledAt(token, y)) return null;
    for (let x = 0; x < source.width; x += 1) {
      const sx = Math.min(
        Math.floor(x / cell) * cell + Math.floor(cell / 2),
        source.width - 1,
      );
      const sy = Math.min(
        Math.floor(y / cellHeight) * cellHeight + Math.floor(cellHeight / 2),
        source.height - 1,
      );
      const sample = coverIndex(source, sx, sy);
      const inkDensity = light
        ? 255 - source.luma[sample]
        : source.luma[sample];
      const contrasted = clamp(
        128 + (inkDensity - 128) * params.contrast,
        0,
        255,
      );
      const glyph = glyphs[Math.floor(Math.sqrt(contrasted / 255) * 9)];
      const gx = x % cell;
      const gy = y % cellHeight;
      const glyphRow = Math.floor((gy * 7) / inkRows);
      const glyphColumn = Math.floor((gx * 5) / inkColumns);
      const ink =
        gx < inkColumns &&
        gy < inkRows &&
        (glyph[glyphRow] & (1 << (4 - glyphColumn))) !== 0;
      const pixel = (y * source.width + x) * 4;
      const sampled = sample * 4;
      for (let color = 0; color < 3; color += 1) {
        const texture = ink ? source.pixels[sampled + color] : paper;
        output[pixel + color] =
          source.pixels[pixel + color] * 0.6 + texture * 0.4;
      }
      output[pixel + 3] = source.pixels[pixel + 3];
    }
  }
  return output;
}

async function halftonePixels(
  source: PixelSource,
  light: boolean,
  token: RenderToken,
  params: EffectParams,
) {
  const cell = Math.round(params.cell);
  const center = (cell - 1) / 2;
  const output = new Uint8ClampedArray(source.pixels.length);
  const paper = light ? 255 : 0;
  output.fill(paper);
  for (let alpha = 3; alpha < output.length; alpha += 4) output[alpha] = 255;
  for (let y = 0; y < source.height; y += cell) {
    if (await cancelledAt(token, y)) return null;
    for (let x = 0; x < source.width; x += cell) {
      const sampledLuma = sampleCover(source, x, y);
      const luma = light ? 255 - sampledLuma : sampledLuma;
      const contrasted = clamp(
        128 + (luma - 128) * params.contrast,
        0,
        255,
      );
      const radius = (cell / 2) * (0.3 + 0.7 * Math.sqrt(contrasted / 255));
      const sx = Math.min(x + Math.floor(cell / 2), source.width - 1);
      const sy = Math.min(y + Math.floor(cell / 2), source.height - 1);
      const dot = coverIndex(source, sx, sy) * 4;
      for (let dy = 0; dy < Math.min(cell, source.height - y); dy += 1) {
        for (let dx = 0; dx < Math.min(cell, source.width - x); dx += 1) {
          const distance = Math.hypot(dx - center, dy - center);
          const sourcePixel = ((y + dy) * source.width + x + dx) * 4;
          const coverage =
            Math.max(0, Math.min(1, radius + 0.5 - distance)) *
            (source.pixels[dot + 3] / 255);
          for (let color = 0; color < 3; color += 1) {
            const texture =
              source.pixels[dot + color] * coverage + paper * (1 - coverage);
            output[sourcePixel + color] =
              source.pixels[sourcePixel + color] * 0.6 + texture * 0.4;
          }
          output[sourcePixel + 3] = source.pixels[sourcePixel + 3];
        }
      }
    }
  }
  return output;
}

async function scanlinePixels(
  source: PixelSource,
  light: boolean,
  token: RenderToken,
  params: EffectParams,
) {
  const spacing = Math.round(params.spacing);
  const gain = 1 - params.strength;
  const output = new Uint8ClampedArray(source.pixels.length);
  for (let y = 0; y < source.height; y += 1) {
    if (await cancelledAt(token, y)) return null;
    const rowGain = y % spacing === 0 ? gain : 1;
    for (let x = 0; x < source.width; x += 1) {
      const pixel = (y * source.width + x) * 4;
      for (let color = 0; color < 3; color += 1) {
        const value = source.pixels[pixel + color];
        output[pixel + color] = light
          ? value + (255 - value) * (1 - rowGain)
          : value * rowGain;
      }
      output[pixel + 3] = source.pixels[pixel + 3];
    }
  }
  return output;
}

async function horizontalBox(
  source: Uint8ClampedArray,
  target: Uint8ClampedArray,
  width: number,
  height: number,
  radius: number,
  token: RenderToken,
) {
  const window = radius * 2 + 1;
  for (let y = 0; y < height; y += 1) {
    if (await cancelledAt(token, y)) return false;
    const row = y * width * 4;
    for (let color = 0; color < 3; color += 1) {
      let sum = 0;
      for (let k = -radius; k <= radius; k += 1) {
        sum += source[row + clamp(k, 0, width - 1) * 4 + color];
      }
      for (let x = 0; x < width; x += 1) {
        target[row + x * 4 + color] = sum / window;
        sum +=
          source[row + Math.min(width - 1, x + radius + 1) * 4 + color] -
          source[row + Math.max(0, x - radius) * 4 + color];
      }
    }
  }
  return true;
}

async function verticalBox(
  source: Uint8ClampedArray,
  target: Uint8ClampedArray,
  width: number,
  height: number,
  radius: number,
  token: RenderToken,
) {
  const window = radius * 2 + 1;
  for (let x = 0; x < width; x += 1) {
    if (await cancelledAt(token, x)) return false;
    const column = x * 4;
    for (let color = 0; color < 3; color += 1) {
      let sum = 0;
      for (let k = -radius; k <= radius; k += 1) {
        sum += source[clamp(k, 0, height - 1) * width * 4 + column + color];
      }
      for (let y = 0; y < height; y += 1) {
        target[y * width * 4 + column + color] = sum / window;
        sum +=
          source[
            Math.min(height - 1, y + radius + 1) * width * 4 + column + color
          ] - source[Math.max(0, y - radius) * width * 4 + column + color];
      }
    }
  }
  return true;
}

async function boxBlur(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  blur: number,
  token: RenderToken,
) {
  const radius = Math.max(1, Math.round(blur));
  let source = new Uint8ClampedArray(pixels);
  let target = new Uint8ClampedArray(pixels.length);
  for (let pass = 0; pass < 3; pass += 1) {
    target.set(source);
    if (!(await horizontalBox(source, target, width, height, radius, token))) {
      return null;
    }
    source = target;
    target = new Uint8ClampedArray(pixels.length);
    target.set(source);
    if (!(await verticalBox(source, target, width, height, radius, token))) {
      return null;
    }
    source = target;
    target = new Uint8ClampedArray(pixels.length);
  }
  return source;
}

async function adjustedPixels(
  source: PixelSource,
  adjust: RenderAdjust,
  token: RenderToken,
) {
  let pixels = source.pixels;
  if (adjust.blur > 0) {
    const blurred = await boxBlur(
      pixels,
      source.width,
      source.height,
      adjust.blur,
      token,
    );
    if (!blurred) return null;
    pixels = blurred;
  }
  const tint = adjust.tint;
  const changesColor =
    adjust.brightness !== 1 ||
    adjust.contrast !== 1 ||
    adjust.saturation !== 1 ||
    (tint !== null && tint.amount > 0);
  if (!changesColor) return new Uint8ClampedArray(pixels);
  const output = new Uint8ClampedArray(pixels);
  const tintRgb = tint
    ? [
        Number.parseInt(tint.color.slice(1, 3), 16),
        Number.parseInt(tint.color.slice(3, 5), 16),
        Number.parseInt(tint.color.slice(5, 7), 16),
      ]
    : null;
  const tintAmount = tint?.amount ?? 0;
  for (let y = 0; y < source.height; y += 1) {
    if (await cancelledAt(token, y)) return null;
    const row = y * source.width * 4;
    for (let x = 0; x < source.width; x += 1) {
      const offset = row + x * 4;
      let r = pixels[offset] * adjust.brightness;
      let g = pixels[offset + 1] * adjust.brightness;
      let b = pixels[offset + 2] * adjust.brightness;
      r = (r - 128) * adjust.contrast + 128;
      g = (g - 128) * adjust.contrast + 128;
      b = (b - 128) * adjust.contrast + 128;
      const luma = r * 0.2126 + g * 0.7152 + b * 0.0722;
      r = luma + (r - luma) * adjust.saturation;
      g = luma + (g - luma) * adjust.saturation;
      b = luma + (b - luma) * adjust.saturation;
      if (tintRgb && tintAmount > 0) {
        r = r * (1 - tintAmount) + tintRgb[0] * tintAmount;
        g = g * (1 - tintAmount) + tintRgb[1] * tintAmount;
        b = b * (1 - tintAmount) + tintRgb[2] * tintAmount;
      }
      output[offset] = clamp(r, 0, 255);
      output[offset + 1] = clamp(g, 0, 255);
      output[offset + 2] = clamp(b, 0, 255);
    }
  }
  return output;
}

function grainAt(x: number, y: number) {
  let hash = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263);
  hash = Math.imul(hash ^ (hash >>> 13), 1274126177);
  hash ^= hash >>> 16;
  return (hash >>> 0) / 4294967295;
}

async function finishPixels(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  adjust: RenderAdjust,
  token: RenderToken,
) {
  if (adjust.vignette === 0 && adjust.grain === 0) return pixels;
  const output = new Uint8ClampedArray(pixels);
  for (let y = 0; y < height; y += 1) {
    if (await cancelledAt(token, y)) return null;
    const row = y * width * 4;
    const ny = ((y + 0.5) / height) * 2 - 1;
    for (let x = 0; x < width; x += 1) {
      const offset = row + x * 4;
      if (adjust.vignette > 0) {
        const nx = ((x + 0.5) / width) * 2 - 1;
        const distance = Math.min(1, Math.hypot(nx, ny) / Math.SQRT2);
        const falloff =
          distance <= 0.35 ? 0 : Math.min(1, (distance - 0.35) / 0.65);
        const factor = 1 - adjust.vignette * falloff * falloff;
        output[offset] = pixels[offset] * factor;
        output[offset + 1] = pixels[offset + 1] * factor;
        output[offset + 2] = pixels[offset + 2] * factor;
      }
      if (adjust.grain > 0) {
        const delta = (grainAt(x, y) - 0.5) * adjust.grain * 96;
        output[offset] = clamp(output[offset] + delta, 0, 255);
        output[offset + 1] = clamp(output[offset + 1] + delta, 0, 255);
        output[offset + 2] = clamp(output[offset + 2] + delta, 0, 255);
      }
    }
  }
  return output;
}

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
