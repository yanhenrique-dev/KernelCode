import type { AgentModel, ModelSetting } from "../model/models";

const SETTING_ORDER = [
  "fast",
  "lead",
  "effort",
  "sidekick",
  "reasoning",
  "reasoningEffort",
  "serviceTier",
  "thinking",
  "variant",
  "agent",
  "context",
];

/** Toolbar pill order: reasoning level first, then the remaining controls. */
const PILL_ORDER = [
  "effort",
  "reasoning",
  "reasoningEffort",
  "variant",
  "lead",
  "sidekick",
  "fast",
  "thinking",
  "serviceTier",
  "context",
];

function sortSettingsByOrder(
  settings: ModelSetting[],
  order: readonly string[],
): ModelSetting[] {
  return [...settings].sort((a, b) => {
    const ai = order.indexOf(a.id);
    const bi = order.indexOf(b.id);
    return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi);
  });
}

export function pickerSettings(model: AgentModel): ModelSetting[] {
  return sortSettingsByOrder(menuVisibleSettings(model), SETTING_ORDER);
}

/** Settings without the OpenCode agent row, which never shows in the menu. */
function menuVisibleSettings(model: AgentModel): ModelSetting[] {
  return (model.settings ?? []).filter(
    (setting) => !(model.harness === "opencode" && setting.id === "agent"),
  );
}

/** Standalone toolbar pills, reasoning level first. */
export function pillSettings(model: AgentModel): ModelSetting[] {
  return sortSettingsByOrder(menuVisibleSettings(model), PILL_ORDER);
}
