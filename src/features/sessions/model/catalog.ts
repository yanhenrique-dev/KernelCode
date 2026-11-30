import { t, type LocaleKey } from "../../../shared/lib/locale";
import type { CatalogFailureReason } from "../../../integrations/harness/core/catalogError";
import type { HarnessId } from "./harness";
import type { AgentModel } from "./modelTypes";

export type CatalogState = "idle" | "loading" | "live" | "failed";
export type CatalogSource = "cache" | "live";

export type CatalogStatus = {
  state: CatalogState;
  reason?: CatalogFailureReason;
  at: number;
};

export type CatalogEntry = CatalogStatus & {
  models: AgentModel[] | null;
  defaultId?: string;
  source: CatalogSource | null;
};

export { CatalogError } from "../../../integrations/harness/core/catalogError";
export type { CatalogFailureReason } from "../../../integrations/harness/core/catalogError";

const CACHE_KEY = "kernelcode.harnessCatalogCache";
const CACHE_SCHEMA = 3;
// Schema 3 only adds the optional defaultId; a schema 2 cache is still safe.
const READABLE_CACHE_SCHEMAS = new Set([2, 3]);
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;

type CacheEntry = {
  schema: number;
  savedAt: number;
  models: AgentModel[];
  defaultId?: string;
};
type Cache = Partial<Record<HarnessId, CacheEntry>>;

const IDLE: CatalogEntry = {
  models: null,
  source: null,
  state: "idle",
  at: 0,
};

let entries: Partial<Record<HarnessId, CatalogEntry>> = {};
let version = 0;
const listeners = new Set<() => void>();

function emit() {
  version += 1;
  for (const listener of listeners) listener();
}

export function subscribeCatalog(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getCatalogVersion(): number {
  return version;
}

export function catalogEntry(harness: HarnessId): CatalogEntry {
  return entries[harness] ?? IDLE;
}

export function catalogStatus(harness: HarnessId): CatalogStatus {
  const { state, reason, at } = catalogEntry(harness);
  return { state, reason, at };
}

export function catalogModels(harness: HarnessId): AgentModel[] | null {
  return catalogEntry(harness).models;
}

export function catalogDefaultId(harness: HarnessId): string | undefined {
  return catalogEntry(harness).defaultId;
}

/** Publish a catalog. Live entries are persisted; cached entries are not. */
export function setCatalog(
  harness: HarnessId,
  models: AgentModel[],
  defaultId: string | undefined,
  source: CatalogSource,
): void {
  if (models.length === 0) return;
  entries = {
    ...entries,
    [harness]: {
      models,
      defaultId,
      source,
      state: source === "live" ? "live" : "idle",
      at: Date.now(),
    },
  };
  if (source === "live") rememberCatalog(harness, models, defaultId);
  emit();
}

/** The probe started; keep the last models visible while it runs. */
export function beginCatalogLoad(harness: HarnessId): void {
  const current = catalogEntry(harness);
  entries = {
    ...entries,
    [harness]: {
      ...current,
      state: "loading",
      reason: undefined,
      at: Date.now(),
    },
  };
  emit();
}

/** The probe failed; the previous models (cache or live) stay usable. */
export function failCatalog(
  harness: HarnessId,
  reason: CatalogFailureReason,
): void {
  const current = catalogEntry(harness);
  entries = {
    ...entries,
    [harness]: {
      ...current,
      state: "failed",
      reason,
      at: Date.now(),
    },
  };
  emit();
}

/** Test seam and window reset. */
export function resetCatalog(): void {
  entries = {};
  emit();
}

function isUsableEntry(entry: unknown): entry is CacheEntry {
  if (!entry || typeof entry !== "object") return false;
  const { schema, savedAt, models } = entry as {
    schema?: unknown;
    savedAt?: unknown;
    models?: unknown;
  };
  if (typeof schema !== "number" || !READABLE_CACHE_SCHEMAS.has(schema)) {
    return false;
  }
  if (typeof savedAt !== "number" || !Number.isFinite(savedAt)) return false;
  if (!Array.isArray(models) || models.length === 0) return false;
  return models.every(
    (model): model is AgentModel =>
      !!model &&
      typeof model === "object" &&
      typeof (model as { id?: unknown }).id === "string" &&
      typeof (model as { harness?: unknown }).harness === "string",
  );
}

function readCache(): Cache {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};
    return parsed as Cache;
  } catch {
    return {};
  }
}

function writeCache(cache: Cache): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch {}
}

/** Load the last fetched catalogs so the picker opens full while probing. */
export function applyCatalogCache(now = Date.now()): number {
  const cache = readCache();
  let applied = 0;
  for (const [id, entry] of Object.entries(cache) as [HarnessId, CacheEntry][]) {
    if (!isUsableEntry(entry)) continue;
    if (now - entry.savedAt > CACHE_TTL_MS) continue;
    if (catalogEntry(id).source !== null) continue;
    entries = {
      ...entries,
      [id]: {
        models: entry.models,
        defaultId: entry.defaultId,
        source: "cache",
        state: "idle",
        at: entry.savedAt,
      },
    };
    applied += 1;
  }
  if (applied > 0) emit();
  return applied;
}

/** True when a stored entry can no longer be trusted: malformed, written by
 * an older schema, or past the TTL. */
export function isCatalogStale(id: HarnessId, now = Date.now()): boolean {
  const entry = readCache()[id];
  if (!entry) return false;
  return !isUsableEntry(entry) || now - entry.savedAt > CACHE_TTL_MS;
}

/** Persist a fresh catalog; the picker reads it back within the TTL window. */
export function rememberCatalog(
  id: HarnessId,
  models: AgentModel[],
  defaultId?: string,
): void {
  if (!models.length) return;
  const cache = readCache();
  cache[id] = { schema: CACHE_SCHEMA, savedAt: Date.now(), models, defaultId };
  writeCache(cache);
}

export function clearCatalogCache(): void {
  try {
    localStorage.removeItem(CACHE_KEY);
  } catch {}
}

/** One-line reason for the model picker notice and the provider rows. */
export function catalogFailureLabel(
  reason: CatalogFailureReason,
  tr: (key: LocaleKey, vars?: Record<string, string | number>) => string = (
    key,
    vars,
  ) => t("en", key, vars),
  _harness?: HarnessId,
): string {
  const key = `settings.providers.catalog.reason.${reason}` as LocaleKey;
  return tr(key);
}
