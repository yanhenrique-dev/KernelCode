import type { EffectParams } from "./effectParams";
import {
  clamp,
  cancelledAt,
  coverIndex,
  sampleCover,
  type PixelSource,
  type RenderToken,
} from "./pixelsCore";

export function nonePixels(source: PixelSource) {
  return new Uint8ClampedArray(source.pixels);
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

export async function ditherPixels(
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

export async function asciiPixels(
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

export async function halftonePixels(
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

export async function scanlinePixels(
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
