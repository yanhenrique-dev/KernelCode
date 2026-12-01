import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { RenderAdjust } from "./adjust";
import {
  NEVER_CANCELLED,
  lumaOf,
  renderPixels,
  type PixelSource,
  type RenderToken,
} from "./pixels";

/**
 * Behaviour lock for the pixel pipeline before it is split into modules.
 * Every digest below was captured from the single-file implementation; a
 * mismatch means the extracted decoders no longer produce the same bytes.
 */
const WIDTH = 17;
const HEIGHT = 13;

function fixture(): PixelSource {
  const pixels = new Uint8ClampedArray(WIDTH * HEIGHT * 4);
  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      const offset = (y * WIDTH + x) * 4;
      pixels[offset] = (x * 37 + y * 11) % 256;
      pixels[offset + 1] = (x * 7 + y * 53) % 256;
      pixels[offset + 2] = (x * x * 3 + y * 17) % 256;
      pixels[offset + 3] = (x + y) % 5 === 0 ? 0 : (x * 13 + y * 29) % 256;
    }
  }
  return { width: WIDTH, height: HEIGHT, pixels, luma: lumaOf(pixels) };
}

const ALL_ADJUST: RenderAdjust = {
  blur: 2,
  brightness: 1.2,
  contrast: 1.3,
  saturation: 0.7,
  tint: { color: "#ff8800", amount: 0.25 },
  vignette: 0.7,
  grain: 0.5,
};

type Case = {
  id: string;
  effect: Parameters<typeof renderPixels>[1];
  light: boolean;
  adjust: Partial<RenderAdjust> | null;
  params?: Record<string, number | string> | null;
};

const GOLDEN: Record<string, string> = {
  "none-default": "c919bcbad785453c8fbef0055eaf58fa34507f90375edbe2341d798b1d20e026",
  "none-brightness": "4e0946541a3b9681f62e26e9b28e6fcded908eab87608c2de3b5a7c85bd3d5e5",
  "none-contrast": "c07286858c9a10468488de8c107cff14d557d4645e190265e21d82708f4d8ec9",
  "none-saturation-zero": "0c93b16b064526294cfe1e8369687bc4ce769b82b6c9fd0b1b349296c852cbd0",
  "none-saturation-double": "bf56a4f9561f6a3d45352b9b83bc4571fcc84bab1764c1f5a3bea0e5883bb55a",
  "none-tint": "923d3e6a11a0c2177ba246cd8ba07145c7be0f1b52b9abbb23dcb72127027c1e",
  "none-blur-one": "efaa5eda9fb54b99caeacc00efb258abc83e37e742e9b8efe2a54055cc15cbe2",
  "none-blur-four": "ff833c2c0417c1c6d1bd99a789c79ed4e5fbae86527a2fc00286268c1c892e4a",
  "none-vignette": "5e8422c5a92ccee2ed24d78d30edb9a780c64f9dac60bcf557885809b8a1c82d",
  "none-grain": "1ddae50a2c6283b0a22fd7abb6fb0d95c5d9e8553e4db6723d290a7348a64cb1",
  "none-all": "d348d4244293021bfec877603c1b1ed8a5fc989a7ecda6550c96ec1b0c2b7587",
  "dither-default": "ae31fe5c37a06119b00832f37d8fb3bc6febbb000534b197461d589f82167726",
  "dither-scale-one": "fcb40246701bcf5ba8833f7a1e477d060821756543eff47a5869f16c15d59dd6",
  "dither-scale-four": "9c397cb5a8c2f67b0e0603fcc85f5ba9a4edbeb15ca81cad01a073f300850e81",
  "dither-threshold-zero": "98dd3d83786f604726735df67ce4f8942b906a7f612a3a1bf949bfa33dce6ae2",
  "dither-all": "d6e9f97395ac1476f175e2c1f3ea87908352d2e46d9c486a0a2b79eb5a3d5f37",
  "ascii-dark": "f2d87e03f64baec71b8f27947a11c7f32a0375175ee8f4369c429157f7fd4181",
  "ascii-light": "7e5ea54efe2645ac52b2897a709845b41c2ad89d2da3f76e50f65a2c5cb0a9f9",
  "ascii-small-contrast": "de2833ca124ec40194d5d27ed535bf76ebe27f001318ee1043ee810af30cfb36",
  "ascii-large-contrast": "d3015b95980bccdc99c5b9b42e9ae227448c32c95e8c506700b58b3dece51721",
  "ascii-blur": "1f71771117c33a0bc52e80c410dba425c087c0c24f66c3af1d62781d353d2d2b",
  "ascii-all": "ea2eb47f2c555610ea617675411037c213ba214d42682f16f26090b22dc4eead",
  "halftone-dark": "db6f9fc5bcba12e8ee924b5cedd004f70c8647974f081648a7e5fa71c9fdc656",
  "halftone-light": "3c5f78737bc5c208704288222dff153b2b840bef9e56a3fb6c67302f2fabc786",
  "halftone-small": "e0e802a9cb65fdbbed0acd2f9205a57d82363c6d3f905a3ac039b128976efebd",
  "halftone-large": "ad5260fd342fe5f1436455265f675a99cd6903f3eaaaac2731e879ed80a40f4a",
  "halftone-tint": "367ba9135933e44f12100ff07bb740e4955dc7659561baa67002414a3c169d3e",
  "halftone-all": "f4173adfb16f3f521781ca0aa56a3d99680a05db945a0d447f45e165f4121638",
  "scanlines-dark": "d757e8fd3d34654c67bafbf13d90e10a5b6cf5b4b30e4d6844df4918f42a7a09",
  "scanlines-light": "fdf40128d267202ff49891284f18cb722415555a73394be81ca683303445740e",
  "scanlines-thin": "462de81b5f5004581d9482b51b764846c22870fbe830750eb2133ea6d648b401",
  "scanlines-wide": "3cc12f7588da33e5bb37d0b9c6b9429dbe59001c289f5b173b712ec089f27fc3",
  "scanlines-all": "98225ca33006a71a58340ee7075dfcb3c49449fd7587b0ed78861d4073b67f32",
  "unknown-effect": "d348d4244293021bfec877603c1b1ed8a5fc989a7ecda6550c96ec1b0c2b7587",
  "none-blur-grain": "caef28e20263efe9e940ea39366ffaa8efb715e326e0343d872be46a65a3b12e",
  "scanlines-vignette": "c9fb82b3d321a29326841f7a24d3a149487c6df5c542e6f20c190f50fc46c24d",
};

const CASES: Case[] = [
  { id: "none-default", effect: "none", light: false, adjust: null },
  { id: "none-brightness", effect: "none", light: false, adjust: { brightness: 0.5 } },
  { id: "none-contrast", effect: "none", light: false, adjust: { contrast: 1.5 } },
  {
    id: "none-saturation-zero",
    effect: "none",
    light: false,
    adjust: { saturation: 0 },
  },
  {
    id: "none-saturation-double",
    effect: "none",
    light: false,
    adjust: { saturation: 2 },
  },
  {
    id: "none-tint",
    effect: "none",
    light: false,
    adjust: { tint: { color: "#3366cc", amount: 0.35 } },
  },
  { id: "none-blur-one", effect: "none", light: false, adjust: { blur: 1 } },
  { id: "none-blur-four", effect: "none", light: false, adjust: { blur: 4 } },
  { id: "none-vignette", effect: "none", light: false, adjust: { vignette: 0.8 } },
  { id: "none-grain", effect: "none", light: false, adjust: { grain: 0.6 } },
  { id: "none-all", effect: "none", light: false, adjust: ALL_ADJUST },
  { id: "dither-default", effect: "dither", light: false, adjust: null },
  {
    id: "dither-scale-one",
    effect: "dither",
    light: false,
    adjust: null,
    params: { "dither.scale": 1 },
  },
  {
    id: "dither-scale-four",
    effect: "dither",
    light: false,
    adjust: null,
    params: { "dither.scale": 4, "dither.threshold": 1 },
  },
  {
    id: "dither-threshold-zero",
    effect: "dither",
    light: true,
    adjust: null,
    params: { scale: 3, threshold: 0 },
  },
  {
    id: "dither-all",
    effect: "dither",
    light: false,
    adjust: ALL_ADJUST,
    params: { "dither.scale": 2 },
  },
  { id: "ascii-dark", effect: "ascii", light: false, adjust: null },
  { id: "ascii-light", effect: "ascii", light: true, adjust: null },
  {
    id: "ascii-small-contrast",
    effect: "ascii",
    light: false,
    adjust: null,
    params: { "ascii.cell": 4, "ascii.contrast": 0.5 },
  },
  {
    id: "ascii-large-contrast",
    effect: "ascii",
    light: true,
    adjust: null,
    params: { "ascii.cell": 12, "ascii.contrast": 1.5 },
  },
  {
    id: "ascii-blur",
    effect: "ascii",
    light: false,
    adjust: { blur: 1 },
    params: { "ascii.cell": 6 },
  },
  { id: "ascii-all", effect: "ascii", light: true, adjust: ALL_ADJUST },
  { id: "halftone-dark", effect: "halftone", light: false, adjust: null },
  { id: "halftone-light", effect: "halftone", light: true, adjust: null },
  {
    id: "halftone-small",
    effect: "halftone",
    light: false,
    adjust: null,
    params: { "halftone.cell": 3, "halftone.contrast": 0.5 },
  },
  {
    id: "halftone-large",
    effect: "halftone",
    light: true,
    adjust: null,
    params: { "halftone.cell": 10, "halftone.contrast": 1.5 },
  },
  {
    id: "halftone-tint",
    effect: "halftone",
    light: true,
    adjust: { tint: { color: "#22aa88", amount: 0.6 } },
  },
  { id: "halftone-all", effect: "halftone", light: false, adjust: ALL_ADJUST },
  { id: "scanlines-dark", effect: "scanlines", light: false, adjust: null },
  { id: "scanlines-light", effect: "scanlines", light: true, adjust: null },
  {
    id: "scanlines-thin",
    effect: "scanlines",
    light: false,
    adjust: null,
    params: { "scanlines.spacing": 2, "scanlines.strength": 0.1 },
  },
  {
    id: "scanlines-wide",
    effect: "scanlines",
    light: true,
    adjust: null,
    params: { "scanlines.spacing": 8, "scanlines.strength": 0.9 },
  },
  { id: "scanlines-all", effect: "scanlines", light: false, adjust: ALL_ADJUST },
  { id: "unknown-effect", effect: "gradient-blur", light: false, adjust: ALL_ADJUST },
  {
    id: "none-blur-grain",
    effect: "none",
    light: false,
    adjust: { blur: 1, grain: 0.2 },
  },
  {
    id: "scanlines-vignette",
    effect: "scanlines",
    light: true,
    adjust: { vignette: 0.5 },
    params: { "scanlines.spacing": 4 },
  },
];

function digest(pixels: Uint8ClampedArray): string {
  return createHash("sha256").update(Buffer.from(pixels)).digest("hex");
}

async function render(
  effect: Parameters<typeof renderPixels>[1],
  light: boolean,
  adjust: Partial<RenderAdjust> | null,
  params?: Record<string, number | string> | null,
  token: RenderToken = NEVER_CANCELLED,
) {
  return renderPixels(
    fixture(),
    effect,
    light,
    adjust as RenderAdjust | null,
    token,
    params,
  );
}

describe("pixel pipeline characterisation", () => {
  it.each(CASES)("matches the captured bytes for $id", async (testCase) => {
    const output = await render(
      testCase.effect,
      testCase.light,
      testCase.adjust,
      testCase.params,
    );
    expect(output).not.toBeNull();
    expect(output).toHaveLength(WIDTH * HEIGHT * 4);
    expect(digest(output as Uint8ClampedArray)).toBe(GOLDEN[testCase.id]);
  });

  it("keeps the documented checkpoint cadence", async () => {
    const checksFor = async (
      effect: Parameters<typeof renderPixels>[1],
      adjust: Partial<RenderAdjust> | null = null,
      params?: Record<string, number | string>,
    ) => {
      let checks = 0;
      const token: RenderToken = {
        cancelled: false,
        checkpoint: async () => {
          checks += 1;
        },
      };
      // 96 rows guarantee three 32-row checkpoints for row-based loops.
      const source: PixelSource = {
        width: 17,
        height: 96,
        pixels: new Uint8ClampedArray(17 * 96 * 4),
        luma: new Uint8Array(17 * 96),
      };
      const output = await renderPixels(
        source,
        effect,
        false,
        adjust as RenderAdjust,
        token,
        params,
      );
      expect(output).not.toBeNull();
      return checks;
    };

    expect(await checksFor("none")).toBe(0);
    expect(await checksFor("scanlines")).toBe(3);
    expect(await checksFor("dither", null, { "dither.scale": 2 })).toBe(3);
    expect(await checksFor("ascii")).toBe(3);
    expect(await checksFor("halftone")).toBe(3);
    expect(await checksFor("none", { vignette: 0.5 })).toBe(3);
    // Three horizontal passes × (three rows + the single column checkpoint).
    expect(await checksFor("none", { blur: 1 })).toBe(12);
  });

  it("returns null once the token is cancelled, except for the pure copy", async () => {
    const cancelledAfterFirstCheck = (): RenderToken => {
      let checks = 0;
      return {
        get cancelled() {
          return checks > 0;
        },
        checkpoint: async () => {
          checks += 1;
        },
      };
    };

    for (const effect of ["scanlines", "dither", "ascii", "halftone"] as const) {
      expect(await render(effect, false, null, null, cancelledAfterFirstCheck())).toBeNull();
    }
    expect(
      await render("none", false, { blur: 1 }, null, cancelledAfterFirstCheck()),
    ).toBeNull();
    // The no-op copy has no row loop, so it never reaches a checkpoint.
    expect(
      await render("none", false, null, null, cancelledAfterFirstCheck()),
    ).not.toBeNull();
  });

  it("measures luma over the requested byte prefix", () => {
    const source = fixture();
    const luma = lumaOf(source.pixels, 8);
    expect(luma).toHaveLength(2);
    expect(Array.from(luma)).toEqual(Array.from(source.luma.slice(0, 2)));
  });
});
