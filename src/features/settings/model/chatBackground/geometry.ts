import type { BackgroundFit } from "./config";

export type ImageSize = { width: number; height: number };

type FocalPoint = { x: number; y: number };

type ContainRect = { left: number; top: number; width: number; height: number };

/** The part of the image that the chat pane shows, in 0 to 1 image coordinates. */
type VisibleRegion = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type VisibleRegionInput = {
  imageWidth: number;
  imageHeight: number;
  /** Chat pane width divided by its height. */
  boxAspect: number;
  /**
   * Chat pane size in CSS pixels. Only natural-size fits (`center`) need it;
   * the others depend on the aspect alone.
   */
  boxWidth?: number;
  boxHeight?: number;
  fit: BackgroundFit;
  zoom: number;
  focal: FocalPoint;
};

type FocalFromPointerInput = Omit<VisibleRegionInput, "focal">;

const FULL_REGION: VisibleRegion = { x: 0, y: 0, width: 1, height: 1 };

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function positive(value: number, fallback: number) {
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function finite(value: number, fallback: number) {
  return Number.isFinite(value) ? value : fallback;
}

/**
 * Mirrors `background-size`, `background-position` and the artwork's
 * `scale(zoom)` around the focal point. The element is modelled as
 * `boxAspect × 1`, so the result does not depend on pixels.
 */
function scales(input: VisibleRegionInput) {
  const imageWidth = positive(input.imageWidth, 1);
  const imageHeight = positive(input.imageHeight, 1);
  const boxAspect = positive(input.boxAspect, 1.6);
  const boxWidth = positive(
    input.boxWidth ?? boxAspect * 1000,
    boxAspect * 1000,
  );
  const boxHeight = positive(input.boxHeight ?? boxWidth / boxAspect, 1);
  const fit = input.fit;
  const cover = Math.max(boxWidth / imageWidth, boxHeight / imageHeight);
  const contain = Math.min(boxWidth / imageWidth, boxHeight / imageHeight);
  const zoom = clamp(finite(input.zoom, 1), 1, 4);
  if (fit === "fill") {
    return {
      x: (boxWidth / imageWidth) * zoom,
      y: (boxHeight / imageHeight) * zoom,
      boxWidth,
      boxHeight,
    };
  }
  const scale = fit === "cover" ? cover : fit === "contain" ? contain : 1;
  return {
    x: scale * zoom,
    y: scale * zoom,
    boxWidth,
    boxHeight,
  };
}

function axisRegion(scale: number, focal: number) {
  const ratio = positive(scale, 1);
  const start = clamp(focal * (1 - 1 / ratio), 0, 1);
  const end = clamp(focal * (1 - 1 / ratio) + 1 / ratio, 0, 1);
  return { start, size: Math.max(0, end - start) };
}

export function visibleRegion(input: VisibleRegionInput): VisibleRegion {
  if (input.fit === "tile") return FULL_REGION;
  const scale = scales(input);
  const imageWidth = positive(input.imageWidth, 1);
  const imageHeight = positive(input.imageHeight, 1);
  const ratioX = (scale.x * imageWidth) / scale.boxWidth;
  const ratioY = (scale.y * imageHeight) / scale.boxHeight;
  const focalX = clamp(finite(input.focal?.x, 0.5), 0, 1);
  const focalY = clamp(finite(input.focal?.y, 0.5), 0, 1);
  const x = axisRegion(ratioX, focalX);
  const y = axisRegion(ratioY, focalY);
  return {
    x: x.start,
    y: y.start,
    width: x.size,
    height: y.size,
  };
}

function axisFocal(ratio: number, center: number) {
  // At ratio 1 the image exactly fills the axis, so the focus cannot move it.
  if (!(ratio > 1 + 1e-9)) return 0.5;
  return clamp((ratio * clamp(center, 0, 1) - 0.5) / (ratio - 1), 0, 1);
}

/**
 * Inverse of `visibleRegion` for dragging: the focal point that centres the
 * visible region on `center` (0 to 1 image coordinates).
 */
export function focalFromPointer(
  center: FocalPoint,
  input: FocalFromPointerInput,
): FocalPoint {
  if (input.fit === "tile") return { x: 0.5, y: 0.5 };
  const scale = scales({ ...input, focal: center });
  const imageWidth = positive(input.imageWidth, 1);
  const imageHeight = positive(input.imageHeight, 1);
  return {
    x: axisFocal((scale.x * imageWidth) / scale.boxWidth, center.x),
    y: axisFocal((scale.y * imageHeight) / scale.boxHeight, center.y),
  };
}

/** Region centre, the value the drag handle follows. */
export function regionCenter(region: VisibleRegion): FocalPoint {
  return { x: region.x + region.width / 2, y: region.y + region.height / 2 };
}

/** Fits the image inside a box the way `object-fit: contain` does. */
export function containRect(
  boxWidth: number,
  boxHeight: number,
  imageWidth: number,
  imageHeight: number,
): ContainRect {
  const width = positive(boxWidth, 1);
  const height = positive(boxHeight, 1);
  const imageAspect = positive(imageWidth, 1) / positive(imageHeight, 1);
  const boxAspect = width / height;
  if (boxAspect > imageAspect) {
    const nextHeight = height;
    const nextWidth = height * imageAspect;
    return {
      left: (width - nextWidth) / 2,
      top: 0,
      width: nextWidth,
      height: nextHeight,
    };
  }
  const nextWidth = width;
  const nextHeight = width / imageAspect;
  return {
    left: 0,
    top: (height - nextHeight) / 2,
    width: nextWidth,
    height: nextHeight,
  };
}
