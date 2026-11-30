import type { CacheSnapshot } from "virtua";

const WINDOW_CACHE_LIMIT = 32;
type CachedWindow = { count: number; cache: CacheSnapshot };
const windowCaches = new Map<string, CachedWindow>();

/**
 * Measurement cache for the transcript window, keyed by session. Virtua's
 * snapshot is only valid for the item count it was taken from, so the count is
 * stored with it and checked on read.
 */
export function readTranscriptWindowCache(
  key: string | undefined,
  count: number,
): CacheSnapshot | undefined {
  if (!key) return undefined;
  const entry = windowCaches.get(key);
  return entry?.count === count ? entry.cache : undefined;
}

export function writeTranscriptWindowCache(
  key: string | undefined,
  count: number,
  cache: CacheSnapshot,
): void {
  if (!key) return;
  windowCaches.delete(key);
  windowCaches.set(key, { count, cache });
  while (windowCaches.size > WINDOW_CACHE_LIMIT) {
    const oldest = windowCaches.keys().next().value;
    if (oldest === undefined) break;
    windowCaches.delete(oldest);
  }
}

/** Test helper: drop cached measurements between cases. */
export function clearTranscriptWindowCaches(): void {
  windowCaches.clear();
}
