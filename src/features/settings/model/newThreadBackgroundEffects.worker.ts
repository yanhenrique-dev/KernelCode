/// <reference lib="webworker" />

import type { NewThreadBackgroundEffect } from "./backgroundEffectType";
import {
  normalizeRenderAdjust,
  type RenderAdjust,
} from "./chatBackground/adjust";
import {
  lumaOf,
  renderPixels,
  type PixelSource,
  type RenderToken,
} from "./chatBackground/pixels";
import { ByteLruCache } from "./chatBackground/workerCache";
import {
  clampMaxSide,
  effectCacheKey,
  MAX_RENDER_SIDE,
  pruneByRevision,
  type EffectWorkerRequest,
} from "./chatBackground/effectShared";

type Source = PixelSource;

const MAX_CACHE_BYTES = 96 * 1024 * 1024;
const MAX_REDUCED_BYTES = 64 * 1024 * 1024;
const sources = new ByteLruCache<Source>(
  MAX_CACHE_BYTES,
  (source) => source.pixels.byteLength + source.luma.byteLength,
);
/** Downscaled sources reused by every render at the same preview size. */
const reducedSources = new ByteLruCache<Source>(
  MAX_REDUCED_BYTES,
  (source) => source.pixels.byteLength + source.luma.byteLength,
);
const rendered = new ByteLruCache<Blob>(MAX_CACHE_BYTES, (blob) => blob.size);
const active = new Set<number>();
const cancelled = new Set<number>();

function post(id: number, result?: Blob, error?: string, wasCancelled = false) {
  self.postMessage({ id, result, error, cancelled: wasCancelled });
}

function maxSideOf(value: number | undefined) {
  return clampMaxSide(value);
}

function tokenFor(id: number): RenderToken {
  return {
    get cancelled() {
      return cancelled.has(id);
    },
    checkpoint: () =>
      new Promise<void>((resolve) => {
        setTimeout(resolve, 0);
      }),
  };
}

async function loadSource(sourceKey: string, bytes: ArrayBuffer) {
  const decoded = await createImageBitmap(new Blob([bytes]), {
    imageOrientation: "from-image",
  });
  const scale = Math.min(
    1,
    MAX_RENDER_SIDE / decoded.width,
    MAX_RENDER_SIDE / decoded.height,
  );
  const width = Math.max(1, Math.round(decoded.width * scale));
  const height = Math.max(1, Math.round(decoded.height * scale));
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Unable to prepare the background image.");
  context.drawImage(decoded, 0, 0, width, height);
  decoded.close();
  const pixels = context.getImageData(0, 0, width, height).data;
  sources.set(sourceKey, {
    width,
    height,
    pixels,
    luma: lumaOf(pixels),
  });
  pruneByRevision(sources);
}

/** A preview render is reduced straight from the decoded pixels. */
async function reduceSource(
  sourceKey: string,
  source: Source,
  maxSide: number,
  token: RenderToken,
): Promise<Source | null> {
  if (maxSide >= Math.max(source.width, source.height)) return source;
  const cacheKey = `${sourceKey}:${maxSide}`;
  const cached = reducedSources.get(cacheKey);
  if (cached) return cached;
  if (token.cancelled) return null;
  const scale = maxSide / Math.max(source.width, source.height);
  const width = Math.max(1, Math.round(source.width * scale));
  const height = Math.max(1, Math.round(source.height * scale));
  const from = new OffscreenCanvas(source.width, source.height);
  const fromContext = from.getContext("2d");
  if (!fromContext) throw new Error("Unable to prepare the background image.");
  fromContext.putImageData(
    new ImageData(source.pixels, source.width, source.height),
    0,
    0,
  );
  await token.checkpoint();
  if (token.cancelled) return null;
  const to = new OffscreenCanvas(width, height);
  const toContext = to.getContext("2d", { willReadFrequently: true });
  if (!toContext) throw new Error("Unable to prepare the background image.");
  toContext.imageSmoothingEnabled = true;
  toContext.imageSmoothingQuality = "high";
  toContext.drawImage(from, 0, 0, width, height);
  const pixels = toContext.getImageData(0, 0, width, height).data;
  if (token.cancelled) return null;
  const reduced = { width, height, pixels, luma: lumaOf(pixels) };
  reducedSources.set(cacheKey, reduced);
  pruneByRevision(reducedSources);
  return reduced;
}

async function render(
  id: number,
  sourceKey: string,
  effect: NewThreadBackgroundEffect,
  light: boolean,
  value: RenderAdjust | undefined,
  maxSide: number,
  params?: Record<string, number | string>,
) {
  const source = sources.get(sourceKey);
  if (!source) throw new Error("Background source is not loaded.");
  const adjust = normalizeRenderAdjust(value);
  const token = tokenFor(id);
  if (cancelled.has(id)) return null;
  const cacheKey = effectCacheKey({
    sourceKey,
    effect,
    light,
    maxSide,
    adjust,
    params,
  });
  const cached = rendered.get(cacheKey);
  if (cached) return cached;
  const working = await reduceSource(sourceKey, source, maxSide, token);
  if (!working) return null;
  const pixels = await renderPixels(
    working,
    effect,
    light,
    adjust,
    token,
    params,
  );
  if (!pixels) return null;
  const canvas = new OffscreenCanvas(working.width, working.height);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Unable to render the background effect.");
  context.putImageData(
    new ImageData(pixels, working.width, working.height),
    0,
    0,
  );
  const blob = await canvas.convertToBlob({ type: "image/png" });
  if (cancelled.has(id)) return null;
  rendered.set(cacheKey, blob);
  pruneByRevision(rendered);
  return blob;
}

self.onmessage = async (event: MessageEvent<EffectWorkerRequest>) => {
  const request = event.data;
  if (request.kind === "cancel") {
    if (active.has(request.id)) cancelled.add(request.id);
    return;
  }
  try {
    if (request.kind === "load") {
      await loadSource(request.sourceKey, request.bytes);
      post(request.id);
      return;
    }
    active.add(request.id);
    try {
      const blob = await render(
        request.id,
        request.sourceKey,
        request.effect,
        request.light,
        request.adjust,
        maxSideOf(request.maxSide),
        request.params,
      );
      if (blob) post(request.id, blob);
      else post(request.id, undefined, undefined, true);
    } finally {
      active.delete(request.id);
      cancelled.delete(request.id);
    }
  } catch (error) {
    post(
      request.id,
      undefined,
      error instanceof Error ? error.message : String(error),
    );
  }
};

export {};
