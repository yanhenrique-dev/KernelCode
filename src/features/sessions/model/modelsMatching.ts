import { catalogDefaultId, catalogModels } from "./catalog";
import { HARNESS_TITLE, type HarnessId } from "./harness";
import type { AgentModel } from "./modelTypes";
import {
  MODELS,
  defaultModelId,
  findModel,
  modelsFor,
  nativeIdFrom,
  nativeIdOf,
} from "./modelsCatalog";

/** The bundled list never changes, so index it once for `lookupModel`. */
const bundledById = new Map(MODELS.map((model) => [model.id, model]));

/**
 * Catalog entry for a saved model id, live list first and bundled list second.
 *
 * A live overlay replaces the bundled list rather than adding to it, so a
 * model the CLI stops advertising misses `findModel` entirely. Falling back to
 * the bundle keeps the full native id (`claude:opus-5-5` → `claude-opus-5-5`)
 * instead of re-deriving one from the key, which strips the provider prefix
 * and hands the CLI an id it rejects.
 */
function lookupModel(id: string): AgentModel | undefined {
  const live = findModel(id);
  if (live) return live;
  const bundled = bundledById.get(id);
  if (!bundled) return undefined;
  const overlay = catalogModels(bundled.harness);
  if (overlay) {
    const match = uniqueLiveMatch(overlay, nativeIdFrom(id));
    if (match) return match;
    // An OpenCode v2 native id always carries a provider prefix, so a bundled
    // bare slug (`glm-5`) can never launch. Use the live default, not the
    // bundle, or the turn fails on the slug parser.
    if (!bundled.nativeId && hasNamespacedNativeIds(overlay)) {
      const fallbackId = catalogDefaultId(bundled.harness);
      return (fallbackId ? findModel(fallbackId) : undefined) ?? overlay[0];
    }
  }
  return bundled;
}

/**
 * The one live model a saved bare slug can launch, e.g. `glm-5` against
 * `zai-coding-plan/glm-5`. Ambiguous suffixes return nothing on purpose: a
 * silent pick between two providers would switch the user's model.
 */
function uniqueLiveMatch(
  available: AgentModel[],
  slug: string,
): AgentModel | undefined {
  if (!slug) return undefined;
  const matches = available.filter((model) => {
    const native = nativeIdOf(model);
    return native === slug || native.endsWith(`/${slug}`);
  });
  return matches.length === 1 ? matches[0] : undefined;
}

/** True when the catalog namespaces native ids with a provider prefix. */
function hasNamespacedNativeIds(models: AgentModel[]): boolean {
  return models.some((model) => nativeIdOf(model).includes("/"));
}

/**
 * Catalog entry a saved model id genuinely matches: exact key, exact native
 * id, the fuzzy version match, or a unique provider suffix. Returns undefined
 * when the id is unknown, so callers can tell a match from a fallback.
 */
export function matchModel(
  harness: HarnessId,
  id?: string,
): AgentModel | undefined {
  if (!id) return undefined;
  const available = modelsFor(harness);
  const exact = findModel(id);
  if (exact && exact.harness === harness) return exact;
  const slug = nativeIdFrom(id);
  const byNative = available.find((model) => nativeIdOf(model) === slug);
  if (byNative) return byNative;
  const hits = available.filter((model) => {
    const native = nativeIdOf(model);
    return native.startsWith(slug) || slug.startsWith(native);
  });
  if (/\d/.test(slug)) {
    // An exact native match already returned at `byNative` above, so looking
    // for it again inside `hits` (a subset of `available`) cannot find one.
    if (hits.length === 1 && !/\d/.test(nativeIdOf(hits[0]))) {
      return hits[0];
    }
  } else if (hits.length > 0) {
    return hits[0];
  }
  const unique = uniqueLiveMatch(available, slug);
  if (unique) return unique;
  const bundled = bundledById.get(id);
  if (bundled && bundled.harness === harness) {
    // Against a namespaced live catalog a bare bundled slug cannot launch;
    // fall through so the caller uses the live default instead of an id the
    // slug parser rejects.
    if (
      available.length === 0 ||
      bundled.nativeId ||
      !hasNamespacedNativeIds(available)
    ) {
      return withAliasSettings(bundled, available);
    }
  }
  return undefined;
}

/**
 * A concrete version missing from the live catalog borrows the settings of the
 * alias that launches it. Claude lists Opus 5.5 only as `opus`, so a saved
 * `claude:opus-5-5` would otherwise lose its effort and fast options.
 */
function withAliasSettings(
  model: AgentModel,
  available: AgentModel[],
): AgentModel {
  if (model.settings) return model;
  const native = nativeIdOf(model);
  const alias = available.find(
    (item) =>
      item.settings && item.aliasTarget != null && item.aliasTarget === native,
  );
  return alias ? { ...model, settings: alias.settings } : model;
}

const MODEL_WORD_CASE: Record<string, string> = {
  gpt: "GPT",
  glm: "GLM",
  deepseek: "DeepSeek",
  minimax: "MiniMax",
  claude: "Claude",
  gemini: "Gemini",
  qwen: "Qwen",
  kimi: "Kimi",
  grok: "Grok",
  llama: "Llama",
  mistral: "Mistral",
  command: "Command",
  o1: "O1",
  o3: "O3",
  o4: "O4",
};

/**
 * Friendly label for a model slug before the catalog answers. The provider
 * prefix belongs to the launch id, not the chip: `opencode-go/…` used to leak
 * into the composer as `opencode-Go/deepseek-V4.1-Flash` until the live
 * catalog replaced it with "DeepSeek V4.1 Flash".
 */
function modelSlugLabel(nativeId: string): string {
  const slug = nativeId.split("/").pop() ?? nativeId;
  const words = slug.split(/[-_]+/).filter(Boolean);
  if (words.length === 0) return nativeId;
  return words
    .map((word) => {
      const lower = word.toLowerCase();
      const known = MODEL_WORD_CASE[lower];
      if (known) return known;
      if (/^v\d+(?:\.\d+)*$/.test(lower)) return `V${lower.slice(1)}`;
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(" ");
}

function standInModel(harness: HarnessId, requested: string): AgentModel {
  const nativeId = nativeIdFrom(requested);
  return {
    id: requested,
    harness,
    name: nativeId
      ? modelSlugLabel(nativeId)
      : harness.charAt(0).toUpperCase() + harness.slice(1),
    nativeId,
  };
}

/** Matches the model's name, id, upstream provider, or harness title. */
export function matchModelSource(item: AgentModel, needle: string): boolean {
  if (!needle) return true;
  return `${item.name} ${item.id} ${item.provider?.name ?? ""} ${item.provider?.id ?? ""} ${HARNESS_TITLE[item.harness]}`
    .toLowerCase()
    .includes(needle);
}

export function resolveModel(harness: HarnessId, id?: string): AgentModel {
  // An explicit empty choice means "no model yet", unlike an absent choice.
  if (id === "") return standInModel(harness, "");
  const matched = matchModel(harness, id);
  if (matched) return matched;
  // A saved turn names its model even when the live catalog has not loaded it
  // (or dropped it). Keep that id as a readable stand-in: falling back to the
  // harness default here silently relabels the turn as a different model.
  const requested = id?.trim() ?? "";
  if (
    requested &&
    (!requested.includes(":") || requested.startsWith(`${harness}:`))
  ) {
    return standInModel(harness, requested);
  }
  const available = modelsFor(harness);
  // A harness with no catalog at all still gets an empty stand-in, so legacy
  // harnesses without a default keep working until their catalog arrives.
  if (available.length === 0) return standInModel(harness, "");
  const fallbackId = defaultModelId(harness);
  return (fallbackId ? findModel(fallbackId) : undefined) ?? available[0];
}

/** Catalog-reported context window for a model id, when known. */
export function modelContextWindow(id: string): number | undefined {
  const window = findModel(id)?.contextWindow;
  return window && window > 0 ? window : undefined;
}

export function nativeModelId(model: AgentModel | string): string {
  if (typeof model !== "string") {
    return nativeIdOf(model);
  }
  const found = lookupModel(model);
  if (found) {
    return nativeIdOf(found);
  }
  // Last resort: a saved key no catalog knows still trims its outer spaces.
  return nativeIdFrom(model);
}
