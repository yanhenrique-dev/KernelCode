import {
  hasProbedHarnessAvailability,
  isHarnessAvailable,
} from "../../../integrations/harness/core/availabilityState";
import { HARNESSES, type HarnessId } from "./harness";
import type { AgentModel, ModelSetting } from "./modelTypes";
import { defaultModelId, findModel, modelsFor } from "./modelsCatalog";
import {
  type LastModelChoice,
  RECENT_MODEL_LIMIT,
  isPickerProviderVisible,
  loadDefaultModels,
  loadLastModelChoice,
  loadLastModelSettings,
} from "./modelsStorage";
import { loadProjectProviderSettings } from "./projectProviders";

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

function compatibleSettingValue(
  setting: ModelSetting,
  value: string | undefined,
): string | undefined {
  if (value == null) return undefined;
  return setting.options.some((option) => option.value === value)
    ? value
    : undefined;
}
