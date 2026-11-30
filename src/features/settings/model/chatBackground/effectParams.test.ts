import { describe, expect, it } from "vitest";
import {
  effectParamKey,
  effectParamSpecs,
  gradientBlurCssVars,
  normalizeEffectParams,
  withEffectParam,
} from "./effectParams";

describe("effect parameters", () => {
  it("fills every parameter of the effect with its default", () => {
    expect(normalizeEffectParams("scanlines", null)).toEqual({
      spacing: 3,
      strength: 0.48,
    });
    expect(normalizeEffectParams("dither", {})).toEqual({
      scale: 2,
      threshold: 0.5,
    });
    expect(normalizeEffectParams("none", { scale: 1 })).toEqual({});
  });

  it("clamps stored values to the spec range and ignores junk", () => {
    expect(
      normalizeEffectParams("scanlines", {
        "scanlines.spacing": 99,
        "scanlines.strength": -1,
      }),
    ).toEqual({ spacing: 8, strength: 0.1 });
    expect(
      normalizeEffectParams("ascii", {
        "ascii.cell": Number.NaN,
        "ascii.contrast": "1.4",
      }),
    ).toEqual({ cell: 6, contrast: 1 });
  });

  it("reads the prefixed key first and keeps the unprefixed as a fallback", () => {
    expect(
      normalizeEffectParams("halftone", {
        "halftone.cell": 8,
        cell: 3,
        "halftone.contrast": 1.2,
      }),
    ).toEqual({ cell: 8, contrast: 1.2 });
    expect(normalizeEffectParams("halftone", { cell: 5 })).toEqual({
      cell: 5,
      contrast: 1,
    });
  });

  it("writes one parameter without dropping the other effects", () => {
    const stored = withEffectParam(
      { "dither.scale": 3, "scanlines.strength": 0.7 },
      "scanlines",
      "spacing",
      6,
    );
    expect(stored).toEqual({
      "dither.scale": 3,
      "scanlines.strength": 0.7,
      "scanlines.spacing": 6,
    });
  });

  it("builds a stable cache key from the normalized values", () => {
    expect(effectParamKey("dither", null)).toBe("scale=2,threshold=0.5");
    expect(effectParamKey("dither", { "dither.scale": 2 })).toBe(
      "scale=2,threshold=0.5",
    );
    expect(effectParamKey("dither", { "dither.scale": 3 })).not.toBe(
      effectParamKey("dither", null),
    );
  });

  it("exposes the effect spec list for the settings controls", () => {
    expect(effectParamSpecs("gradient-blur").map((spec) => spec.key)).toEqual([
      "soft",
      "strong",
    ]);
    expect(effectParamSpecs("none")).toEqual([]);
  });

  it("only writes the haze variables for the gradient-blur effect", () => {
    expect(gradientBlurCssVars("gradient-blur", null)).toEqual({
      "--gradient-blur-soft": "7px",
      "--gradient-blur-strong": "18px",
    });
    expect(
      gradientBlurCssVars("gradient-blur", {
        "gradient-blur.soft": 100,
        "gradient-blur.strong": 4,
      }),
    ).toEqual({
      "--gradient-blur-soft": "32px",
      "--gradient-blur-strong": "4px",
    });
    expect(gradientBlurCssVars("dither", null)).toEqual({});
  });
});
