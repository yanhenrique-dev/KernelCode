import { describe, expect, it } from "vitest";
import {
  NEVER_CANCELLED,
  lumaOf,
  renderPixels,
  type PixelSource,
  type RenderToken,
} from "./pixels";
import type { RenderAdjust } from "./adjust";

function solid(
  width: number,
  height: number,
  color: [number, number, number],
): PixelSource {
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let offset = 0; offset < pixels.length; offset += 4) {
    pixels[offset] = color[0];
    pixels[offset + 1] = color[1];
    pixels[offset + 2] = color[2];
    pixels[offset + 3] = 255;
  }
  return { width, height, pixels, luma: lumaOf(pixels) };
}

function striped(width: number, height: number): PixelSource {
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const offset = (y * width + x) * 4;
      const value = 10 + x * 5;
      pixels[offset] = value;
      pixels[offset + 1] = value;
      pixels[offset + 2] = value;
      pixels[offset + 3] = 255;
    }
  }
  return { width, height, pixels, luma: lumaOf(pixels) };
}

function pixelAt(
  source: PixelSource | null,
  x: number,
  y: number,
): (number | undefined)[] {
  if (!source) throw new Error("expected rendered pixels");
  const offset = (y * source.width + x) * 4;
  return [
    source.pixels[offset],
    source.pixels[offset + 1],
    source.pixels[offset + 2],
    source.pixels[offset + 3],
  ];
}

async function render(
  source: PixelSource,
  effect: Parameters<typeof renderPixels>[1],
  adjust: Partial<RenderAdjust> | null | undefined,
  token: RenderToken = NEVER_CANCELLED,
  params: Parameters<typeof renderPixels>[5] = null,
) {
  const pixels = await renderPixels(
    source,
    effect,
    false,
    adjust as RenderAdjust,
    token,
    params,
  );
  return pixels
    ? {
        width: source.width,
        height: source.height,
        pixels,
        luma: lumaOf(pixels),
      }
    : null;
}

describe("background pixel pipeline", () => {
  it("computes luma with the Rec. 709 weights", () => {
    const source = solid(1, 1, [100, 150, 200]);
    expect(Array.from(source.luma)).toEqual([143]);
  });

  it("copies the source untouched when there is no adjustment or effect", async () => {
    const source = solid(2, 2, [10, 20, 30]);
    const output = await render(source, "none", undefined);
    expect(output?.pixels).toEqual(source.pixels);
    expect(output?.pixels).not.toBe(source.pixels);
  });

  it("applies brightness before contrast and saturation", async () => {
    const output = await render(solid(1, 1, [100, 150, 200]), "none", {
      brightness: 0.5,
    });
    expect(output && pixelAt(output, 0, 0)).toEqual([50, 75, 100, 255]);

    const contrasted = await render(solid(1, 1, [100, 150, 200]), "none", {
      contrast: 1.5,
    });
    expect(contrasted && pixelAt(contrasted, 0, 0)).toEqual([86, 161, 236, 255]);
  });

  it("turns saturation to zero into the luma value", async () => {
    const output = await render(solid(1, 1, [100, 150, 200]), "none", {
      saturation: 0,
    });
    expect(output && pixelAt(output, 0, 0)).toEqual([143, 143, 143, 255]);
  });

  it("mixes the tint over the adjusted color", async () => {
    const output = await render(solid(1, 1, [10, 20, 30]), "none", {
      tint: { color: "#ff0000", amount: 1 },
    });
    expect(output && pixelAt(output, 0, 0)).toEqual([255, 0, 0, 255]);
  });

  it("keeps the center and darkens the corners with vignette", async () => {
    const output = await render(solid(9, 9, [255, 255, 255]), "none", {
      vignette: 1,
    });
    expect(output && pixelAt(output, 4, 4)).toEqual([255, 255, 255, 255]);
    const corner = output && pixelAt(output, 0, 0);
    expect(corner && corner[0]).toBeLessThan(255);
    expect(corner && corner[0]).toBeGreaterThanOrEqual(0);
  });

  it("adds deterministic grain and repeats it on every render", async () => {
    const source = solid(8, 8, [128, 128, 128]);
    const first = await render(source, "none", { grain: 1 });
    const second = await render(source, "none", { grain: 1 });
    expect(first?.pixels).toEqual(second?.pixels);
    expect(first?.pixels).not.toEqual(source.pixels);
  });

  it("softens an impulse with the three-pass box blur", async () => {
    const source = solid(9, 9, [0, 0, 0]);
    const center = (4 * 9 + 4) * 4;
    source.pixels[center] = 255;
    source.pixels[center + 1] = 255;
    source.pixels[center + 2] = 255;
    source.luma = lumaOf(source.pixels);
    const output = await render(source, "none", { blur: 1 });
    const softened = output && pixelAt(output, 4, 4);
    expect(softened && softened[0]).toBeLessThan(255);
    expect(softened && softened[0]).toBeGreaterThan(0);
  });

  it("runs adjustments before the effect", async () => {
    const source = solid(1, 2, [100, 100, 100]);
    const output = await render(source, "scanlines", {
      tint: { color: "#ff0000", amount: 1 },
    });
    expect(output && pixelAt(output, 0, 0)).toEqual([133, 0, 0, 255]);
    expect(output && pixelAt(output, 0, 1)).toEqual([255, 0, 0, 255]);
  });

  it("checks the cancellation token every 32 rows", async () => {
    let checks = 0;
    const token: RenderToken = {
      cancelled: false,
      checkpoint: async () => {
        checks += 1;
      },
    };
    const output = await render(solid(2, 64, [10, 20, 30]), "scanlines", null, token);
    expect(output).not.toBeNull();
    expect(checks).toBe(2);
  });

  it("returns null as soon as the token reports cancellation", async () => {
    let checks = 0;
    const token: RenderToken = {
      get cancelled() {
        return checks > 0;
      },
      checkpoint: async () => {
        checks += 1;
      },
    };
    const output = await render(solid(2, 64, [10, 20, 30]), "scanlines", null, token);
    expect(output).toBeNull();
    expect(checks).toBe(1);
  });

  it("darkens only the rows selected by the scanline spacing", async () => {
    const source = solid(1, 3, [100, 100, 100]);
    const output = await render(source, "scanlines", null, NEVER_CANCELLED, {
      "scanlines.spacing": 2,
      "scanlines.strength": 0.5,
    });
    expect(output && pixelAt(output, 0, 0)).toEqual([50, 50, 50, 255]);
    expect(output && pixelAt(output, 0, 1)).toEqual([100, 100, 100, 255]);
    expect(output && pixelAt(output, 0, 2)).toEqual([50, 50, 50, 255]);
  });

  it("clamps scanline params to the spec range", async () => {
    const source = solid(1, 2, [100, 100, 100]);
    const output = await render(source, "scanlines", null, NEVER_CANCELLED, {
      "scanlines.spacing": 0,
      "scanlines.strength": 2,
    });
    // spacing 0 becomes 2 and strength 2 becomes 0.9.
    expect(output && pixelAt(output, 0, 0)).toEqual([10, 10, 10, 255]);
    expect(output && pixelAt(output, 0, 1)).toEqual([100, 100, 100, 255]);
  });

  it("falls back to the default when a stored param is not a number", async () => {
    const source = solid(1, 2, [100, 100, 100]);
    const fallback = await render(source, "scanlines", null, NEVER_CANCELLED, {
      "scanlines.strength": "strong",
    });
    const defaults = await render(source, "scanlines", null);
    expect(fallback?.pixels).toEqual(defaults?.pixels);
  });

  it("repeats the dither color inside each scale block", async () => {
    const source = striped(4, 4);
    const output = await render(source, "dither", null, NEVER_CANCELLED, {
      "dither.scale": 2,
    });
    expect(output && pixelAt(output, 0, 0)).toEqual(pixelAt(output, 1, 1));
    expect(output && pixelAt(output, 2, 0)).toEqual(pixelAt(output, 3, 1));
    const single = await render(source, "dither", null, NEVER_CANCELLED, {
      "dither.scale": 1,
    });
    expect(output?.pixels).not.toEqual(single?.pixels);
  });
});
