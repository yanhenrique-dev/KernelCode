import { t as enT, type Translate } from "../../../shared/lib/locale";
import type { ModelSetting } from "../model/models";

/** English fallback for helpers called outside a React render. */
export const enTranslate: Translate = (key, vars) => enT("en", key, vars);

export function settingLabel(
  setting: ModelSetting,
  tr: Translate = enTranslate,
): string {
  return setting.id === "effort" || setting.id === "reasoning"
    ? tr("model.setting.effort")
    : setting.label;
}

export function settingValue(
  setting: ModelSetting,
  values: Record<string, string>,
): string {
  return values[setting.id] ?? setting.value;
}

export function settingValueLabel(
  setting: ModelSetting,
  values: Record<string, string>,
): string {
  const value = settingValue(setting, values);
  return setting.options.find((option) => option.value === value)?.label ?? value;
}
