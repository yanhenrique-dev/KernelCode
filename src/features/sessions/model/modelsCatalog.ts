import {
  catalogDefaultId,
  catalogEntry,
  catalogModels,
  getCatalogVersion,
  resetCatalog,
  setCatalog,
  subscribeCatalog,
} from "./catalog";
import type { HarnessId } from "./harness";
import type { AgentModel } from "./modelTypes";
import { loadDefaultModels } from "./modelsStorage";

/** Catalog order for the combined model list. */
const HARNESS_ORDER: HarnessId[] = ["opencode"];

export const MODELS: AgentModel[] = [
  { id: "opencode:glm-5", harness: "opencode", name: "GLM 5" },
  { id: "opencode:minimax-m2.5", harness: "opencode", name: "MiniMax M2.5" },
  { id: "opencode:kimi-k2.5", harness: "opencode", name: "Kimi K2.5" },
  {
    id: "opencode:deepseek-v4-flash",
    harness: "opencode",
    name: "DeepSeek V4 Flash",
  },
  { id: "opencode:qwen-3.5", harness: "opencode", name: "Qwen 3.5" },
  { id: "opencode:grok-4.5", harness: "opencode", name: "Grok 4.5" },
  {
    id: "opencode:claude-sonnet-4.6",
    harness: "opencode",
    name: "Claude Sonnet 4.6",
  },
  { id: "opencode:gpt-5.4", harness: "opencode", name: "GPT-5.4" },
];

const DEFAULT_MODEL_ID: Record<HarnessId, string> = {
  opencode: "opencode:glm-5",
};

const EMPTY_MODELS: AgentModel[] = [];

export const subscribeModels = subscribeCatalog;
export const getModelSnapshot = getCatalogVersion;

export function setHarnessModels(
  harness: HarnessId,
  models: AgentModel[],
  preferredDefaultId?: string,
  options?: { fromCache?: boolean },
) {
  if (models.length === 0) return;
  setCatalog(
    harness,
    models,
    pickDefaultId(
      harness,
      models,
      preferredDefaultId,
      catalogDefaultId(harness),
    ),
    options?.fromCache ? "cache" : "live",
  );
}

/** True when a CLI catalog replaced the built-in fallback list. */
export function hasLiveCatalog(harness: HarnessId): boolean {
  return catalogModels(harness) != null;
}

/** True when this run's probe produced the list, not the saved copy. */
export function hasProbedCatalog(harness: HarnessId): boolean {
  return catalogEntry(harness).source === "live";
}

/** Test seam and window reset. */
export function resetHarnessModelOverlays() {
  resetCatalog();
}

export function defaultModelId(harness: HarnessId): string {
  return (
    catalogDefaultId(harness) ??
    catalogModels(harness)?.[0]?.id ??
    DEFAULT_MODEL_ID[harness]
  );
}

// `modelsFor`/`findModel` sit in render bodies (every session card, every
// provider row, the picker itself), so they must not rebuild the catalog on
// each call. These caches are dropped whenever the catalog store changes.
let baseByHarness: Partial<Record<HarnessId, AgentModel[]>> | null = null;
let allCache: AgentModel[] | null = null;
let indexById: Map<string, AgentModel> | null = null;

subscribeCatalog(() => {
  baseByHarness = null;
  allCache = null;
  indexById = null;
});

function baseModelsFor(harness: HarnessId): AgentModel[] {
  if (!baseByHarness) {
    const grouped: Partial<Record<HarnessId, AgentModel[]>> = {};
    for (const model of MODELS) {
      (grouped[model.harness] ??= []).push(model);
    }
    baseByHarness = grouped;
  }
  return baseByHarness[harness] ?? EMPTY_MODELS;
}

export function modelsFor(harness: HarnessId): AgentModel[] {
  return catalogModels(harness) ?? baseModelsFor(harness);
}

export function allModels(): AgentModel[] {
  return (allCache ??= HARNESS_ORDER.flatMap(modelsFor));
}

export function findModel(id: string): AgentModel | undefined {
  if (!indexById) {
    const index = new Map<string, AgentModel>();
    // First writer wins, matching the previous `allModels().find(...)` order.
    for (const model of allModels()) {
      if (!index.has(model.id)) index.set(model.id, model);
    }
    indexById = index;
  }
  return indexById.get(id);
}

function pickDefaultId(
  harness: HarnessId,
  models: AgentModel[],
  preferredDefaultId?: string,
  previousDefaultId?: string,
): string {
  // A catalog refresh must not promote whichever model the CLI now lists
  // first. Keep the user's explicit default, then the default this session
  // already showed, before honoring a provider hint or the list order.
  const savedDefault = loadDefaultModels()[harness];
  const available = new Set(models.map((model) => model.id));
  for (const candidate of [
    savedDefault,
    previousDefaultId,
    preferredDefaultId,
    DEFAULT_MODEL_ID[harness],
  ]) {
    if (candidate && available.has(candidate)) return candidate;
  }
  return models[0]?.id ?? DEFAULT_MODEL_ID[harness];
}

export function nativeIdFrom(id: string): string {
  const trimmed = id.trim();
  const colon = trimmed.indexOf(":");
  const slug = colon >= 0 ? trimmed.slice(colon + 1) : trimmed;
  const bracket = slug.indexOf("[");
  return bracket >= 0 ? slug.slice(0, bracket) : slug;
}

export function nativeIdOf(model: AgentModel): string {
  return model.nativeId ?? nativeIdFrom(model.id);
}
