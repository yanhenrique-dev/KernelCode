import type { RenderAdjust } from "./adjust";
import {
  clamp,
  cancelledAt,
  type PixelSource,
  type RenderToken,
} from "./pixelsCore";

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

export async function adjustedPixels(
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
