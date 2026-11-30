import { readJson } from "../../../shared/lib/storage";

/**
 * Tracker fetch filter shared by Linear teams and Jira projects. `null` means
 * "no filter"; `[]` means every known bucket is hidden. The public wrappers in
 * `linear.ts` and `jira.ts` keep their typed signatures and their own keys.
 */
export function visibleIdsForFetch<T extends { id: string }>(
  all: readonly T[],
  hiddenIds: readonly string[],
): string[] | null {
  if (hiddenIds.length === 0) return null;
  const hidden = new Set(hiddenIds);
  const visible = all
    .filter((item) => !hidden.has(item.id))
    .map((item) => item.id);
  if (visible.length === all.length) return null;
  return visible;
}

/** A damaged or non-string entry is ignored, never forwarded to the backend. */
export function loadHiddenIds(key: string): string[] {
  const parsed = readJson<unknown>(key, null);
  if (!Array.isArray(parsed)) return [];
  return parsed.filter(
    (id): id is string => typeof id === "string" && id.length > 0,
  );
}
