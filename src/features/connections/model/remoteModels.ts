import type {
  AgentModel,
  ModelSetting,
  ModelSettingChoice,
} from "../../sessions/model/models";
import { MODELS } from "../../sessions/model/models";
import type { HostModelCatalog, RemoteProvider } from "./protocol";
import {
  loadLocale,
  t as translate,
  type LocaleKey,
} from "../../../shared/lib/locale";

const tr = (
  key: Parameters<typeof translate>[1],
  vars?: Record<string, string | number>,
) => translate(loadLocale(), key, vars);

export type RemoteModelControls = {
  /** The host's current catalog entry, when it lists this model. */
  model?: AgentModel;
  settings: ModelSetting[];
  /** Why some settings are not described by the host's live catalog. */
  fallback?: "no-catalog" | "unlisted" | "saved";
};

const comparable = (id: string) =>
  id
    .replace(/^[a-z]+:/, "")
    .replace(/\[1m\]$/i, "")
    .toLowerCase()
    .replace(/\./g, "-");

/** Matches a saved model to the host catalog, tolerating id scheme changes. */
export function findRemoteModel(
  models: readonly AgentModel[],
  id: string,
): AgentModel | undefined {
  if (!id) return undefined;
  const wanted = comparable(id);
  return (
    models.find((model) => model.id === id) ??
    models.find(
      (model) =>
        comparable(model.id) === wanted ||
        (!!model.nativeId && comparable(model.nativeId) === wanted),
    )
  );
}

const choice = (value: string, label = value): ModelSettingChoice => ({
  value,
  label,
});
const LABEL_KEYS: Record<string, LocaleKey> = {
  none: "model.variant.none",
  minimal: "model.variant.minimal",
  low: "model.variant.low",
  medium: "model.variant.medium",
  high: "model.variant.high",
  xhigh: "model.variant.xhigh",
  max: "model.variant.max",
};
const label = (value: string): string => {
  const key = LABEL_KEYS[value];
  return key ? tr(key) : value;
};
const effort = (id: string, values: string[]): ModelSetting => ({
  id,
  label: tr("conn.reasoning"),
  kind: "select",
  value: "high",
  options: values.map((value) => choice(value, label(value))),
});
/** Conservative definitions for settings the adapter understands,
 * used only when the host cannot describe the session's model. */
function knownSetting(id: string): ModelSetting | undefined {
  if (id === "variant") return effort(id, ["low", "medium", "high"]);
  if (id === "reasoningEffort" || id === "effort")
    return effort(id, ["low", "medium", "high"]);
  if (id === "thinking")
    return effort(id, ["off", "minimal", "low", "medium", "high", "xhigh", "max"]);
  return undefined;
}

function fallbackSettings(
  modelId: string,
  saved: Record<string, string>,
): ModelSetting[] {
  const known = findRemoteModel(MODELS, modelId)?.settings;
  const ids = ["variant", ...Object.keys(saved)];
  const settings = [...(known ?? [])];
  for (const id of ids) {
    if (settings.some((setting) => setting.id === id)) continue;
    const setting = knownSetting(id);
    if (setting) settings.push(setting);
    else if (saved[id])
      settings.push({
        id,
        label: id,
        kind: "select",
        value: saved[id],
        options: [choice(saved[id])],
      });
  }
  return settings;
}

/** Keeps a saved value selectable even when the catalog no longer offers it. */
function withSaved(
  setting: ModelSetting,
  saved: string | undefined,
): ModelSetting {
  if (!saved || setting.options.some((option) => option.value === saved))
    return setting;
  return {
    ...setting,
    options: [
      ...setting.options,
      choice(saved, `${label(saved)}${tr("conn.saved_suffix")}`),
    ],
  };
}

/**
 * Settings controls for a remote session. Effort must never disappear just
 * because the host's catalog is loading, failed, or no longer lists the saved
 * model: those cases fall back to the session's saved values and definitions
 * the provider adapters already understand.
 */
export function remoteModelControls(
  catalog: HostModelCatalog | undefined,
  provider: RemoteProvider,
  modelId: string,
  saved: Record<string, string>,
  savedModelId?: string,
): RemoteModelControls {
  const listed = catalog?.models[provider];
  const model = listed ? findRemoteModel(listed, modelId) : undefined;
  // A newly chosen catalog model uses only what the host says it supports.
  if (model && modelId !== savedModelId)
    return { model, settings: model.settings ?? [] };
  if (!model && !savedModelId) return { settings: [] };
  const settings = [...(model?.settings ?? [])];
  let fallback: RemoteModelControls["fallback"];
  if (!model) {
    settings.push(...fallbackSettings(modelId, saved));
    fallback = listed ? "unlisted" : "no-catalog";
  }
  // Saved settings the current catalog entry no longer describes stay visible.
  for (const id of Object.keys(saved)) {
    if (settings.some((setting) => setting.id === id)) continue;
    const setting = knownSetting(id) ?? {
      id,
      label: id,
      kind: "select" as const,
      value: saved[id],
      options: [choice(saved[id])],
    };
    settings.push(setting);
    fallback ??= "saved";
  }
  return {
    model,
    settings: settings.map((setting) => withSaved(setting, saved[setting.id])),
    fallback,
  };
}

/** Values for `next` model: keep choices it supports, default the rest. */
export function carryModelSettings(
  settings: readonly ModelSetting[],
  current: Record<string, string>,
): Record<string, string> {
  return Object.fromEntries(
    settings.map((setting) => [
      setting.id,
      setting.options.some((option) => option.value === current[setting.id])
        ? current[setting.id]
        : setting.value,
    ]),
  );
}

export function sameModelSettings(
  a: Record<string, string> | undefined,
  b: Record<string, string> | undefined,
): boolean {
  const left = Object.entries(a ?? {});
  return (
    left.length === Object.keys(b ?? {}).length &&
    left.every(([key, value]) => b?.[key] === value)
  );
}
