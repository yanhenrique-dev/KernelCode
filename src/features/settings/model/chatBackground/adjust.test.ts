import { describe, expect, it } from "vitest";
import {
  RENDER_ADJUST_DEFAULT,
  cssAdjustProperties,
  cssAdjustPropertiesForEffect,
  isDefaultRenderAdjust,
  normalizeRenderAdjust,
  renderAdjustKey,
  toBackgroundAdjust,
} from "./adjust";

describe("background adjust", () => {
  it("clamps every value to the documented range", () => {
    expect(
      normalizeRenderAdjust({
        blur: 99,
        brightness: 9,
        contrast: -2,
        saturation: 7,
        tint: { color: "#ABCDEF", amount: 4 },
        vignette: -1,
        grain: 9,
      }),
    ).toEqual({
      blur: 40,
      brightness: 1.5,
      contrast: 0.5,
      saturation: 2,
      tint: { color: "#abcdef", amount: 1 },
      vignette: 0,
      grain: 1,
    });
  });

  it("drops invalid values and tints", () => {
    expect(
      normalizeRenderAdjust({
        blur: Number.NaN,
        brightness: 0.9,
        tint: { color: "red", amount: 0.4 },
      }),
    ).toEqual({
      ...RENDER_ADJUST_DEFAULT,
      brightness: 0.9,
    });
  });

  it("recognizes the neutral configuration", () => {
    expect(isDefaultRenderAdjust(undefined)).toBe(true);
    expect(isDefaultRenderAdjust({ tint: { color: "#000000", amount: 0 } })).toBe(
      true,
    );
    expect(isDefaultRenderAdjust({ grain: 0.01 })).toBe(false);
    expect(isDefaultRenderAdjust({ tint: { color: "#000000", amount: 0.1 } })).toBe(
      false,
    );
  });

  it("builds a stable key that separates every field", () => {
    const base = renderAdjustKey(RENDER_ADJUST_DEFAULT);
    expect(renderAdjustKey({})).toBe(base);
    expect(renderAdjustKey({ blur: 2 })).not.toBe(base);
    expect(renderAdjustKey({ tint: { color: "#112233", amount: 0.5 } })).not.toBe(
      base,
    );
  });

  it("emits the CSS fallback with neutral defaults", () => {
    expect(cssAdjustProperties(undefined)).toEqual({
      "--chat-background-filter": "none",
      "--chat-background-tint": "#000000",
      "--chat-background-tint-opacity": "0",
      "--chat-background-tint-fill": "transparent",
      "--chat-background-vignette": "0",
      "--chat-background-grain": "0",
    });
  });

  it("turns a tint into a fill with alpha", () => {
    expect(
      cssAdjustProperties({
        brightness: 0.5,
        tint: { color: "#ff8000", amount: 0.25 },
        vignette: 0.5,
        grain: 0.2,
      }),
    ).toMatchObject({
      "--chat-background-filter": "blur(0px) brightness(0.5) contrast(1) saturate(1)",
      "--chat-background-tint-fill": "rgb(255 128 0 / 0.25)",
      "--chat-background-vignette": "0.5",
      "--chat-background-grain": "0.2",
    });
  });

  it("keeps pixel effects neutral so adjustments are not applied twice", () => {
    const adjust = { brightness: 1.4, tint: { color: "#ff0000", amount: 0.5 } };
    expect(cssAdjustPropertiesForEffect("dither", adjust)).toEqual(
      cssAdjustProperties(undefined),
    );
    expect(cssAdjustPropertiesForEffect("none", adjust)).toEqual(
      cssAdjustProperties(adjust),
    );
  });

  it("round-trips the stored shape without an empty tint", () => {
    expect(
      toBackgroundAdjust({
        blur: 2,
        tint: { color: "#000000", amount: 0 },
      }),
    ).toEqual({
      blur: 2,
      brightness: 1,
      contrast: 1,
      saturation: 1,
      tint: undefined,
      vignette: 0,
      grain: 0,
    });
  });
});
