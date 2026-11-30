import { describe, expect, it } from "vitest";
import {
  containRect,
  focalFromPointer,
  regionCenter,
  visibleRegion,
  type VisibleRegionInput,
} from "./geometry";

const LANDSCAPE = { imageWidth: 1600, imageHeight: 900 };
const PORTRAIT = { imageWidth: 900, imageHeight: 1600 };
const PANORAMA = { imageWidth: 2100, imageHeight: 900 };
const SQUARE = { imageWidth: 1000, imageHeight: 1000 };

function region(
  input: Partial<VisibleRegionInput> &
    Pick<VisibleRegionInput, "imageWidth" | "imageHeight">,
) {
  return visibleRegion({
    boxAspect: 1.6,
    fit: "cover",
    zoom: 1,
    focal: { x: 0.5, y: 0.5 },
    ...input,
  });
}

function imageAspect(region: {
  width: number;
  height: number;
}, image: { imageWidth: number; imageHeight: number }) {
  return (region.width * image.imageWidth) / (region.height * image.imageHeight);
}

describe("visible region", () => {
  it("keeps the chat pane aspect for every image orientation in cover", () => {
    for (const image of [LANDSCAPE, PORTRAIT, PANORAMA, SQUARE]) {
      const result = region(image);
      expect(imageAspect(result, image)).toBeCloseTo(1.6, 6);
      expect(result.x).toBeGreaterThanOrEqual(0);
      expect(result.y).toBeGreaterThanOrEqual(0);
      expect(result.x + result.width).toBeLessThanOrEqual(1);
      expect(result.y + result.height).toBeLessThanOrEqual(1);
    }
  });

  it("shows a centred letterbox band for a portrait photo", () => {
    const result = region(PORTRAIT);
    expect(result.x).toBeCloseTo(0, 6);
    expect(result.width).toBeCloseTo(1, 6);
    expect(result.y).toBeCloseTo(0.3243, 3);
    expect(result.height).toBeCloseTo(0.3516, 3);
    expect(regionCenter(result).y).toBeCloseTo(0.5, 6);
  });

  it("crops a landscape image on the sides", () => {
    const result = region(LANDSCAPE);
    expect(result.x).toBeCloseTo(0.05, 6);
    expect(result.width).toBeCloseTo(0.9, 6);
    expect(result.height).toBeCloseTo(1, 6);
  });

  it("halves the visible area at 2x zoom", () => {
    const result = region({ ...LANDSCAPE, zoom: 2 });
    expect(result.x).toBeCloseTo(0.275, 6);
    expect(result.width).toBeCloseTo(0.45, 6);
    expect(result.y).toBeCloseTo(0.25, 6);
    expect(result.height).toBeCloseTo(0.5, 6);
  });

  it("moves the crop with the focal point and clamps at the edges", () => {
    const left = region({ ...LANDSCAPE, zoom: 2, focal: { x: 0, y: 0 } });
    expect(left.x).toBeCloseTo(0, 6);
    expect(left.y).toBeCloseTo(0, 6);
    const right = region({ ...LANDSCAPE, zoom: 2, focal: { x: 1, y: 1 } });
    expect(right.x + right.width).toBeCloseTo(1, 6);
    expect(right.y + right.height).toBeCloseTo(1, 6);
  });

  it("shows the whole image for contain, fill and tile at 1x", () => {
    for (const fit of ["contain", "fill", "tile"] as const) {
      expect(region({ ...LANDSCAPE, fit })).toEqual({
        x: 0,
        y: 0,
        width: 1,
        height: 1,
      });
    }
  });

  it("shows the whole image for center when it fits the pane", () => {
    expect(
      region({
        ...LANDSCAPE,
        fit: "center",
        boxWidth: 1600,
        boxHeight: 1000,
      }),
    ).toEqual({ x: 0, y: 0, width: 1, height: 1 });
  });

  it("crops center when the image is larger than the pane", () => {
    const result = region({
      ...LANDSCAPE,
      fit: "center",
      boxWidth: 800,
      boxHeight: 500,
    });
    expect(result.width).toBeCloseTo(0.5, 6);
    expect(result.height).toBeCloseTo(0.5556, 3);
  });

  it("crops contain once zoom passes the fit", () => {
    const result = region({ ...LANDSCAPE, fit: "contain", zoom: 2 });
    expect(result.width).toBeCloseTo(0.5, 6);
    expect(result.height).toBeCloseTo(0.5556, 3);
    expect(imageAspect(result, LANDSCAPE)).toBeCloseTo(1.6, 6);
  });

  it("survives missing and out-of-range values", () => {
    const result = visibleRegion({
      imageWidth: 0,
      imageHeight: Number.NaN,
      boxAspect: 0,
      fit: "cover",
      zoom: Number.NaN,
      focal: { x: -2, y: 3 },
    });
    expect(result.width).toBeGreaterThan(0);
    expect(result.height).toBeGreaterThan(0);
    expect(result.x).toBeGreaterThanOrEqual(0);
    expect(result.y + result.height).toBeLessThanOrEqual(1);
  });
});

describe("focal from pointer", () => {
  it("inverts visibleRegion for cover at any zoom", () => {
    for (const zoom of [1, 1.5, 2, 4]) {
      for (const focal of [0, 0.25, 0.5, 0.73, 1]) {
        const shown = region({
          ...LANDSCAPE,
          zoom,
          focal: { x: focal, y: focal },
        });
        const next = focalFromPointer(regionCenter(shown), {
          ...LANDSCAPE,
          boxAspect: 1.6,
          boxWidth: 1000,
          boxHeight: 625,
          fit: "cover",
          zoom,
        });
        expect(next.x).toBeCloseTo(focal, 5);
        // Cover fits one axis exactly at 1x, so that axis cannot move.
        if (zoom > 1) expect(next.y).toBeCloseTo(focal, 5);
        else expect(next.y).toBe(0.5);
      }
    }
  });

  it("does not move an axis that exactly fills the box", () => {
    const next = focalFromPointer(
      { x: 0.2, y: 0.8 },
      {
        imageWidth: 1600,
        imageHeight: 1000,
        boxAspect: 1.6,
        fit: "cover",
        zoom: 1,
      },
    );
    expect(next.x).toBeCloseTo(0.5, 6);
    expect(next.y).toBeCloseTo(0.5, 6);
  });

  it("clamps a drag past the image edge", () => {
    const next = focalFromPointer(
      { x: -1, y: 2 },
      { ...LANDSCAPE, boxAspect: 1.6, fit: "cover", zoom: 2 },
    );
    expect(next).toEqual({ x: 0, y: 1 });
  });
});

describe("contain rect", () => {
  it("letterboxes a portrait image inside a wide box", () => {
    expect(containRect(400, 200, 900, 1600)).toEqual({
      left: 143.75,
      top: 0,
      width: 112.5,
      height: 200,
    });
  });

  it("pillarboxes a landscape image inside a tall box", () => {
    expect(containRect(200, 400, 1600, 900)).toEqual({
      left: 0,
      top: 143.75,
      width: 200,
      height: 112.5,
    });
  });
});
