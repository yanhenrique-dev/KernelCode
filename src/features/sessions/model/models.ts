import { HARNESSES, HARNESS_TITLE, type HarnessId } from "./harness";
import {
  catalogDefaultId,
  catalogEntry,
  catalogModels,
  getCatalogVersion,
  resetCatalog,
  setCatalog,
  subscribeCatalog,
} from "./catalog";
import type { AgentModel, ModelSetting } from "./modelTypes";
import { loadProjectProviderSettings } from "./projectProviders";
import {
  hasProbedHarnessAvailability,
  isHarnessAvailable,
} from "../../../integrations/harness/core/availabilityState";

export type { AgentModel, ModelSetting, ModelSettingChoice } from "./modelTypes";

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

const FAVORITES_KEY = "kernelcode.favoriteModels";
const HIDDEN_PICKER_PROVIDERS_KEY = "kernelcode.hiddenPickerProviders";
const LAST_MODEL_KEY = "kernelcode.lastModel";
const LAST_MODEL_SETTINGS_KEY = "kernelcode.lastModelSettings";
const DEFAULT_MODELS_KEY = "kernelcode.defaultModels";
const RECENT_MODELS_KEY = "kernelcode.recentModels";
const RECENT_MODEL_LIMIT = 6;

export type LastModelChoice = {
  harness: HarnessId;
  model: string;
};

const HARNESS_ORDER: HarnessId[] = ["opencode"];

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

/** Matches the model's name, id, upstream provider, or harness title. */
export function matchModelSource(item: AgentModel, needle: string): boolean {
  if (!needle) return true;
  return `${item.name} ${item.id} ${item.provider?.name ?? ""} ${item.provider?.id ?? ""} ${HARNESS_TITLE[item.harness]}`
    .toLowerCase()
    .includes(needle);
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

export function defaultModelSettings(
  model: AgentModel,
): Record<string, string> {
  const settings: Record<string, string> = {};
  for (const setting of model.settings ?? []) {
    settings[setting.id] = setting.value;
  }
  return settings;
}

export function mergeModelSettings(
  model: AgentModel,
  current?: Record<string, string>,
): Record<string, string> {
  if (modelsFor(model.harness).length === 0) return { ...current };
  const next = defaultModelSettings(model);
  if (!current) return next;
  for (const setting of model.settings ?? []) {
    const value = compatibleSettingValue(setting, current[setting.id]);
    if (value != null) next[setting.id] = value;
  }
  return next;
}

const EFFORT_SETTING_IDS = new Set([
  "effort",
  "reasoning",
  "reasoningEffort",
  "reasoning_effort",
  // OpenCode exposes reasoning levels as `variant`; Pi uses `thinking`.
  "variant",
  "thinking",
]);

const EFFORT_SETTING_LABEL = /^(effort|reasoning effort|reasoning|thinking)$/i;

const FAST_SETTING_IDS = new Set(["fast", "serviceTier"]);

/** True for the select setting ids that control reasoning effort. */
export function isEffortSettingId(id: string): boolean {
  return EFFORT_SETTING_IDS.has(id);
}

/** True for the ids that toggle fast/priority mode. */
export function isFastSettingId(id: string): boolean {
  return FAST_SETTING_IDS.has(id);
}

/** The select setting that controls reasoning effort for this model, if any. */
export function modelEffortSetting(
  model: AgentModel,
): ModelSetting | undefined {
  return (
    model.settings?.find(
      (setting) =>
        setting.kind === "select" && EFFORT_SETTING_IDS.has(setting.id),
    ) ??
    // Catalogs that only carry the label still get the effort control.
    model.settings?.find(
      (setting) =>
        setting.kind === "select" && EFFORT_SETTING_LABEL.test(setting.label),
    )
  );
}

export function modelEffortLabel(
  model: AgentModel,
  values?: Record<string, string>,
): string | undefined {
  const setting = modelEffortSetting(model);
  if (!setting) return undefined;
  const value = values?.[setting.id] ?? setting.value;
  return (
    setting.options.find((option) => option.value === value)?.label ?? value
  );
}

/**
 * Last chosen effort/fast/etc., used to fill settings the session does not
 * have. A setting the session already carries wins: selecting a model again
 * must not replace its explicit choice with a stale global one from another
 * model, which is what turned a saved max back into the catalog default.
 */
export function preferredModelSettings(
  model: AgentModel,
  current?: Record<string, string>,
): Record<string, string> {
  if (modelsFor(model.harness).length === 0) return { ...current };
  return mergeModelSettings(model, {
    ...loadLastModelSettings(),
    ...current,
  });
}

export function loadLastModelSettings(): Record<string, string> {
  const parsed = readStoredJson(LAST_MODEL_SETTINGS_KEY);
  return parsed === undefined ? {} : parseStringRecord(parsed);
}

export function saveLastModelSettings(
  settings: Record<string, string>,
  mode: "overwrite" | "fill" = "overwrite",
) {
  const prev = loadLastModelSettings();
  const incoming = parseStringRecord(settings);
  const next =
    mode === "fill" ? { ...incoming, ...prev } : { ...prev, ...incoming };
  try {
    localStorage.setItem(LAST_MODEL_SETTINGS_KEY, JSON.stringify(next));
  } catch {
    // private mode / quota
  }
}

export function loadFavoriteModels(): string[] {
  const parsed = readStoredJson(FAVORITES_KEY);
  if (!Array.isArray(parsed)) return [];
  return parsed.filter((id): id is string => typeof id === "string");
}

export function saveFavoriteModels(ids: string[]) {
  try {
    localStorage.setItem(FAVORITES_KEY, JSON.stringify(ids));
  } catch {
    // private mode / quota
  }
}

/** Add or remove a favorite, keeping insertion order. */
export function toggleFavoriteModels(ids: string[], id: string): string[] {
  return ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id];
}

function isHarnessId(value: string): value is HarnessId {
  return HARNESS_ORDER.includes(value as HarnessId);
}

function isLastModelChoice(value: unknown): value is LastModelChoice {
  return (
    typeof value === "object" &&
    value != null &&
    "harness" in value &&
    "model" in value &&
    typeof (value as LastModelChoice).harness === "string" &&
    typeof (value as LastModelChoice).model === "string" &&
    isHarnessId((value as LastModelChoice).harness)
  );
}

/**
 * Installed providers the picker should offer, in HARNESSES order, before any
 * project-level hiding. Shared by the session picker and model menus.
 */
export function visibleModelProviders(options: {
  allowed?: readonly HarnessId[] | null;
  available: (id: HarnessId) => boolean;
  probed: boolean;
  hidden?: (id: HarnessId) => boolean;
}): HarnessId[] {
  return HARNESSES.filter(
    (id) =>
      (!options.allowed || options.allowed.includes(id)) &&
      !(options.hidden?.(id) ?? false) &&
      showProviderInModelPicker(id, options.available(id), options.probed),
  );
}

/**
 * Models for the right-click quick menu: recent picks from visible providers,
 * with the current model pinned when it is still visible. Hidden providers are
 * dropped here as well as in the full picker, so a quick pick cannot switch
 * back to a provider the user turned off in Settings.
 */
export function recentPickerModels(
  current: AgentModel,
  recent: readonly LastModelChoice[],
  find: (id: string) => AgentModel | undefined,
  visible: readonly HarnessId[],
  limit = RECENT_MODEL_LIMIT,
): AgentModel[] {
  const allowed = new Set(visible);
  const models = recent.flatMap((choice) => {
    const item = find(choice.model);
    return item?.harness === choice.harness && allowed.has(item.harness)
      ? [item]
      : [];
  });
  if (
    allowed.has(current.harness) &&
    find(current.id)?.harness === current.harness &&
    !models.some((item) => item.id === current.id)
  ) {
    models.push(current);
  }
  return models.slice(0, limit);
}

let pickerVisibilityVersion = 0;
const pickerVisibilityListeners = new Set<() => void>();

function emitPickerVisibility() {
  pickerVisibilityVersion += 1;
  for (const listener of pickerVisibilityListeners) listener();
}

export function subscribePickerVisibility(
  onStoreChange: () => void,
): () => void {
  pickerVisibilityListeners.add(onStoreChange);
  return () => {
    pickerVisibilityListeners.delete(onStoreChange);
  };
}

export function getPickerVisibilitySnapshot(): number {
  return pickerVisibilityVersion;
}

export function loadHiddenPickerProviders(): HarnessId[] {
  const parsed = readStoredJson(HIDDEN_PICKER_PROVIDERS_KEY);
  if (!Array.isArray(parsed)) return [];
  return parsed.filter(
    (id): id is HarnessId => typeof id === "string" && isHarnessId(id),
  );
}

export function isPickerProviderVisible(id: HarnessId): boolean {
  return !loadHiddenPickerProviders().includes(id);
}

export function savePickerProviderVisible(id: HarnessId, visible: boolean) {
  const hidden = new Set(loadHiddenPickerProviders());
  if (visible) hidden.delete(id);
  else hidden.add(id);
  try {
    localStorage.setItem(
      HIDDEN_PICKER_PROVIDERS_KEY,
      JSON.stringify([...hidden]),
    );
  } catch {
    // private mode / quota
  }
  emitPickerVisibility();
}

/**
 * Installed providers the user has not hidden appear as picker tabs.
 * Before the first probe we keep them visible so the tab strip does not
 * collapse to Favorites and then jump once CLIs are found.
 */
function showProviderInModelPicker(
  id: HarnessId,
  installed: boolean,
  probed: boolean,
): boolean {
  if (!isPickerProviderVisible(id)) return false;
  return !probed || installed;
}

export function loadDefaultModels(): Partial<Record<HarnessId, string>> {
  const parsed = readStoredJson(DEFAULT_MODELS_KEY);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {};
  }
  const out: Partial<Record<HarnessId, string>> = {};
  for (const [key, value] of Object.entries(parsed)) {
    if (isHarnessId(key) && typeof value === "string" && value) {
      out[key] = value;
    }
  }
  return out;
}

export function saveDefaultModel(harness: HarnessId, model: string) {
  const next = { ...loadDefaultModels(), [harness]: model };
  try {
    localStorage.setItem(DEFAULT_MODELS_KEY, JSON.stringify(next));
  } catch {
    // private mode / quota
  }
}

/** User-picked model for a provider, else the catalog default. */
export function preferredModelId(harness: HarnessId): string {
  const saved = loadDefaultModels()[harness];
  if (saved) return saved;
  const last = loadLastModelChoice();
  if (last?.harness === harness) return last.model;
  return defaultModelId(harness);
}

/** A provider hidden globally or for this project must not be picked again. */
function isHarnessHidden(
  cwd: string | undefined,
  harness: HarnessId,
): boolean {
  return (
    (loadProjectProviderSettings(cwd).hidden ?? []).includes(harness) ||
    !isPickerProviderVisible(harness)
  );
}

/**
 * True when an existing blank session must follow a different provider: its
 * own was hidden, or the probe confirms it is not installed.
 */
export function needsProviderRepair(
  cwd: string | undefined,
  harness: HarnessId,
): boolean {
  return (
    isHarnessHidden(cwd, harness) ||
    (hasProbedHarnessAvailability() && !isHarnessAvailable(harness))
  );
}

/**
 * Pick the preferred provider when it is still visible and installed; otherwise
 * the first installed visible one. When every visible CLI is missing, keep a
 * visible provider so its install hint stays actionable: a provider the user
 * explicitly hid is never resurrected as a fallback.
 */
function chooseEnabledHarness(
  preferred: HarnessId,
  visible: readonly HarnessId[],
  installed: (id: HarnessId) => boolean,
): HarnessId {
  if (visible.length === 0) return preferred;
  if (visible.includes(preferred) && installed(preferred)) return preferred;
  return visible.find(installed) ?? visible[0] ?? preferred;
}

/**
 * `preferred` unless the project or the picker hides it, in which case the
 * first provider still visible. Falls back to `preferred` only when the user
 * has hidden every provider, so a conversation always has a provider.
 */
export function firstEnabledHarness(
  cwd: string | undefined,
  preferred: HarnessId,
): HarnessId {
  const chosen = HARNESSES.includes(preferred)
    ? preferred
    : (HARNESSES[0] ?? preferred);
  const hidden = new Set(loadProjectProviderSettings(cwd).hidden ?? []);
  const visible = HARNESSES.filter(
    (id) => !hidden.has(id) && isPickerProviderVisible(id),
  );
  const probed = hasProbedHarnessAvailability();
  const installed = (id: HarnessId) =>
    showProviderInModelPicker(id, isHarnessAvailable(id), probed);
  return chooseEnabledHarness(chosen, visible, installed);
}

/** Provider + model new conversations should start with. */
export function defaultSessionChoice(cwd?: string): LastModelChoice {
  const project = loadProjectProviderSettings(cwd);
  const last = loadLastModelChoice();
  const harness = firstEnabledHarness(
    cwd,
    project.defaultHarness ?? last?.harness ?? "opencode",
  );
  const saved =
    project.models?.[harness] ??
    (project.defaultHarness === harness ? project.defaultModel : undefined);
  // New sessions inherit the last model the user picked. If that model left
  // the catalog (or no choice was ever made), start with no selection instead
  // of silently pinning a hardcoded default.
  const catalogued =
    last?.harness === harness && findModel(last.model)?.harness === harness;
  const model = saved ?? (catalogued && last ? last.model : "");
  return { harness, model };
}

export function loadLastModelChoice(): LastModelChoice | null {
  const parsed = readStoredJson(LAST_MODEL_KEY);
  return isLastModelChoice(parsed) ? parsed : null;
}

function writeLastModelChoice(harness: HarnessId, model: string) {
  try {
    localStorage.setItem(LAST_MODEL_KEY, JSON.stringify({ harness, model }));
  } catch {
    // private mode / quota
  }
}

export function saveLastModelChoice(harness: HarnessId, model: string) {
  saveDefaultModel(harness, model);
  writeLastModelChoice(harness, model);
}

export function loadRecentModelChoices(): LastModelChoice[] {
  const parsed = readStoredJson(RECENT_MODELS_KEY);
  if (!Array.isArray(parsed)) return [];
  const seen = new Set<string>();
  const choices: LastModelChoice[] = [];
  for (const item of parsed) {
    if (!isLastModelChoice(item)) continue;
    const choice = item;
    const key = `${choice.harness}\0${choice.model}`;
    if (seen.has(key)) continue;
    seen.add(key);
    choices.push(choice);
    if (choices.length === RECENT_MODEL_LIMIT) break;
  }
  return choices;
}

export function saveRecentModelChoice(
  harness: HarnessId,
  model: string,
): LastModelChoice[] {
  const next = [
    { harness, model },
    ...loadRecentModelChoices().filter(
      (choice) => choice.harness !== harness || choice.model !== model,
    ),
  ].slice(0, RECENT_MODEL_LIMIT);
  try {
    localStorage.setItem(RECENT_MODELS_KEY, JSON.stringify(next));
  } catch {
    // private mode / quota
  }
  // The picker is the user's explicit choice; remember it for next session.
  writeLastModelChoice(harness, model);
  return next;
}

/** Stored JSON that is missing or corrupt reads as absent for every loader. */
function readStoredJson(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return undefined;
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

function parseStringRecord(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const out: Record<string, string> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === "string") out[key] = entry;
  }
  return out;
}

function compatibleSettingValue(
  setting: ModelSetting,
  value: string | undefined,
): string | undefined {
  if (value == null) return undefined;
  return setting.options.some((option) => option.value === value)
    ? value
    : undefined;
}

function nativeIdFrom(id: string): string {
  const trimmed = id.trim();
  const colon = trimmed.indexOf(":");
  const slug = colon >= 0 ? trimmed.slice(colon + 1) : trimmed;
  const bracket = slug.indexOf("[");
  return bracket >= 0 ? slug.slice(0, bracket) : slug;
}

function nativeIdOf(model: AgentModel): string {
  return model.nativeId ?? nativeIdFrom(model.id);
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
