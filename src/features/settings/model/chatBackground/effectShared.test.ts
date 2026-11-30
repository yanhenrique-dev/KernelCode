import { describe, expect, it } from "vitest";
import {
  clampMaxSide,
  effectCacheKey,
  effectiveLight,
  MAX_RENDER_SIDE,
  pruneByRevision,
  revisionOf,
} from "./effectShared";

describe("effectShared", () => {
  it("folds the theme out of effects that ignore it", () => {
    expect(effectiveLight("dither", true)).toBe(false);
    expect(effectiveLight("none", true)).toBe(false);
    expect(effectiveLight("ascii", true)).toBe(true);
    expect(effectiveLight("ascii", false)).toBe(false);
  });

  it("clamps the preview size to the render limit", () => {
    expect(clampMaxSide(undefined)).toBe(MAX_RENDER_SIDE);
    expect(clampMaxSide(Number.NaN)).toBe(MAX_RENDER_SIDE);
    expect(clampMaxSide(0)).toBe(1);
    expect(clampMaxSide(512)).toBe(512);
    expect(clampMaxSide(99_999)).toBe(MAX_RENDER_SIDE);
  });

  it("reads the revision suffix", () => {
    expect(revisionOf("/tmp/bg.png?v=7")).toBe(7);
    expect(revisionOf("/tmp/bg.png?x=1&v=12")).toBe(12);
    expect(revisionOf("/tmp/bg.png")).toBe(0);
  });

  it("keeps only the newest revisions", () => {
    const map = new Map<string, number>([
      ["a?v=1", 1],
      ["b?v=1", 2],
      ["a?v=2", 3],
      ["a?v=3", 4],
      ["a?v=4", 5],
    ]);
    pruneByRevision(map);
    expect([...map.keys()].sort()).toEqual(["a?v=2", "a?v=3", "a?v=4"]);
  });

  it("builds one stable key for the client and the worker", () => {
    expect(
      effectCacheKey({
        sourceKey: "/tmp/bg.png?v=3",
        effect: "ascii",
        light: true,
        maxSide: 512,
        adjust: {
          blur: 0,
          brightness: 1,
          contrast: 1,
          saturation: 1,
          vignette: 0,
          grain: 0,
        },
      }),
    ).toBe(
      "/tmp/bg.png?v=3:ascii:true:512:0:1:1:1:none:0:0:cell=6,contrast=1",
    );
  });

  it("uses the same key for a dither render under either scheme", () => {
    const light = effectCacheKey({
      sourceKey: "s?v=1",
      effect: "dither",
      light: true,
      maxSide: 512,
    });
    const dark = effectCacheKey({
      sourceKey: "s?v=1",
      effect: "dither",
      light: false,
      maxSide: 512,
    });
    expect(light).toBe(dark);
  });
});
