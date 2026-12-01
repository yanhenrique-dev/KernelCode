import type { RenderAdjust } from "./adjust";
import { clamp, cancelledAt, type RenderToken } from "./pixelsCore";

function grainAt(x: number, y: number) {
  let hash = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263);
  hash = Math.imul(hash ^ (hash >>> 13), 1274126177);
  hash ^= hash >>> 16;
  return (hash >>> 0) / 4294967295;
}

export async function finishPixels(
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
