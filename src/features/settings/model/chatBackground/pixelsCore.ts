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

export function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

/** Cancellation is cooperative: the worker only checks every 32 rows. */
export async function cancelledAt(token: RenderToken, row: number) {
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

export function coverIndex(source: PixelSource, x: number, y: number) {
  const sourceX = Math.max(0, Math.min(source.width - 1, Math.floor(x)));
  const sourceY = Math.max(0, Math.min(source.height - 1, Math.floor(y)));
  return sourceY * source.width + sourceX;
}

export function sampleCover(source: PixelSource, x: number, y: number) {
  return source.luma[coverIndex(source, x, y)];
}
