import type { NewThreadBackgroundEffect } from "../appearance";
import { renderAdjustKey, type RenderAdjust } from "./adjust";
import type { BackgroundAdjust } from "./config";
import { effectParamKey } from "./effectParams";

/**
 * Shared policy for the chat-background effect pipeline. The client and the
 * worker must agree on the cache key and on the pruning rules, or the worker
 * re-renders what the client already holds (and the caches diverge silently).
 */

/** Longest side of a rendered effect, in pixels. */
export const MAX_RENDER_SIDE = 2048;

/** How many source revisions the caches keep before dropping the oldest. */
export const MAX_CACHED_REVISIONS = 3;

export function clampMaxSide(value: number | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return MAX_RENDER_SIDE;
  }
  return Math.min(MAX_RENDER_SIDE, Math.max(1, Math.round(value)));
}

const REVISION_SUFFIX = /[?&]v=(\d+)/;

/** The revision suffix the source path carries (`?v=N`). */
export function revisionOf(key: string): number {
  const match = REVISION_SUFFIX.exec(key);
  return match ? Number(match[1]) : 0;
}

/**
 * Retain only the newest source revisions, including all effect/theme
 * variants. A late stale job may discard itself, but must never evict a
 * newer source.
 */
export function pruneByRevision(
  map: {
    keys(): IterableIterator<string>;
    delete(key: string): void;
  },
  keepRevisions = MAX_CACHED_REVISIONS,
): void {
  const revisions = new Set<number>();
  for (const key of map.keys()) revisions.add(revisionOf(key));
  if (revisions.size <= keepRevisions) return;
  const keep = new Set(
    [...revisions].sort((a, b) => b - a).slice(0, keepRevisions),
  );
  for (const key of map.keys()) {
    if (!keep.has(revisionOf(key))) map.delete(key);
  }
}

/**
 * Effects that do not respond to the light/dark scheme; folding that into the
 * key keeps one render instead of two identical ones.
 */
export function effectiveLight(
  effect: NewThreadBackgroundEffect,
  light: boolean,
): boolean {
  return effect === "none" || effect === "dither" ? false : light;
}

/**
 * Cache key for one rendered effect. Field order never changes: the worker
 * embeds it in its own cache, so both sides must produce the same string.
 */
export function effectCacheKey(input: {
  sourceKey: string;
  effect: NewThreadBackgroundEffect;
  light: boolean;
  maxSide: number;
  adjust?: BackgroundAdjust | RenderAdjust | null;
  params?: Record<string, number | string> | null;
}): string {
  return [
    input.sourceKey,
    input.effect,
    effectiveLight(input.effect, input.light),
    input.maxSide,
    renderAdjustKey(input.adjust),
    effectParamKey(input.effect, input.params),
  ].join(":");
}

/** Worker protocol, shared by both sides. */
export type EffectLoadRequest = {
  kind: "load";
  id: number;
  sourceKey: string;
  bytes: ArrayBuffer;
};

export type EffectRenderRequest = {
  kind: "render";
  id: number;
  sourceKey: string;
  effect: NewThreadBackgroundEffect;
  light: boolean;
  adjust?: RenderAdjust;
  maxSide?: number;
  params?: Record<string, number | string>;
};

export type EffectCancelRequest = {
  kind: "cancel";
  id: number;
};

export type EffectWorkerRequest =
  | EffectLoadRequest
  | EffectRenderRequest
  | EffectCancelRequest;

export type EffectWorkerResponse = {
  id: number;
  result?: Blob;
  error?: string;
  cancelled?: boolean;
};
