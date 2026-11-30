import type { LocaleKey } from "../../../../shared/lib/locale";
import type { NewThreadBackgroundEffect } from "../appearance";

type EffectParamSpec = {
  key: string;
  min: number;
  max: number;
  step: number;
  default: number;
  /** Suffix shown next to the value in the settings card. */
  unit?: string;
  labelKey: LocaleKey;
  descriptionKey: LocaleKey;
};

export type EffectParams = Record<string, number>;

/** Parameters each effect understands. Effects not listed take no parameters. */
export const EFFECT_PARAM_SPECS: Partial<
  Record<NewThreadBackgroundEffect, readonly EffectParamSpec[]>
> = {
  dither: [
    {
      key: "scale",
      min: 1,
      max: 4,
      step: 1,
      default: 2,
      unit: "px",
      labelKey: "settings.appearance.chat_background.params.dither.scale.label",
      descriptionKey:
        "settings.appearance.chat_background.params.dither.scale.description",
    },
    {
      key: "threshold",
      min: 0,
      max: 1,
      step: 0.01,
      default: 0.5,
      labelKey:
        "settings.appearance.chat_background.params.dither.threshold.label",
      descriptionKey:
        "settings.appearance.chat_background.params.dither.threshold.description",
    },
  ],
  ascii: [
    {
      key: "cell",
      min: 4,
      max: 12,
      step: 1,
      default: 6,
      unit: "px",
      labelKey: "settings.appearance.chat_background.params.ascii.cell.label",
      descriptionKey:
        "settings.appearance.chat_background.params.ascii.cell.description",
    },
    {
      key: "contrast",
      min: 0.5,
      max: 1.5,
      step: 0.01,
      default: 1,
      labelKey:
        "settings.appearance.chat_background.params.ascii.contrast.label",
      descriptionKey:
        "settings.appearance.chat_background.params.ascii.contrast.description",
    },
  ],
  halftone: [
    {
      key: "cell",
      min: 3,
      max: 10,
      step: 1,
      default: 4,
      unit: "px",
      labelKey:
        "settings.appearance.chat_background.params.halftone.cell.label",
      descriptionKey:
        "settings.appearance.chat_background.params.halftone.cell.description",
    },
    {
      key: "contrast",
      min: 0.5,
      max: 1.5,
      step: 0.01,
      default: 1,
      labelKey:
        "settings.appearance.chat_background.params.halftone.contrast.label",
      descriptionKey:
        "settings.appearance.chat_background.params.halftone.contrast.description",
    },
  ],
  scanlines: [
    {
      key: "spacing",
      min: 2,
      max: 8,
      step: 1,
      default: 3,
      unit: "px",
      labelKey:
        "settings.appearance.chat_background.params.scanlines.spacing.label",
      descriptionKey:
        "settings.appearance.chat_background.params.scanlines.spacing.description",
    },
    {
      key: "strength",
      min: 0.1,
      max: 0.9,
      step: 0.01,
      default: 0.48,
      labelKey:
        "settings.appearance.chat_background.params.scanlines.strength.label",
      descriptionKey:
        "settings.appearance.chat_background.params.scanlines.strength.description",
    },
  ],
  "gradient-blur": [
    {
      key: "soft",
      min: 0,
      max: 32,
      step: 1,
      default: 7,
      unit: "px",
      labelKey:
        "settings.appearance.chat_background.params.gradient_blur.soft.label",
      descriptionKey:
        "settings.appearance.chat_background.params.gradient_blur.soft.description",
    },
    {
      key: "strong",
      min: 0,
      max: 64,
      step: 1,
      default: 18,
      unit: "px",
      labelKey:
        "settings.appearance.chat_background.params.gradient_blur.strong.label",
      descriptionKey:
        "settings.appearance.chat_background.params.gradient_blur.strong.description",
    },
  ],
};

export function effectParamSpecs(
  effect: NewThreadBackgroundEffect,
): readonly EffectParamSpec[] {
  return EFFECT_PARAM_SPECS[effect] ?? [];
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

/** Completes missing values with the defaults for the selected effect. */
export function normalizeEffectParams(
  effect: NewThreadBackgroundEffect,
  raw: Record<string, number | string> | null | undefined,
): EffectParams {
  const params: EffectParams = {};
  for (const spec of effectParamSpecs(effect)) {
    const stored = raw?.[`${effect}.${spec.key}`] ?? raw?.[spec.key];
    params[spec.key] =
      typeof stored === "number" && Number.isFinite(stored)
        ? clamp(stored, spec.min, spec.max)
        : spec.default;
  }
  return params;
}

/** Stable cache key for a complete parameter set. */
export function effectParamKey(
  effect: NewThreadBackgroundEffect,
  params: Record<string, number | string> | null | undefined,
): string {
  const normalized = normalizeEffectParams(effect, params);
  return Object.entries(normalized)
    .map(([key, value]) => `${key}=${value}`)
    .join(",");
}

/** Writes one parameter without dropping the others already stored. */
export function withEffectParam(
  raw: Record<string, number | string> | null | undefined,
  effect: NewThreadBackgroundEffect,
  key: string,
  value: number,
): Record<string, number | string> {
  return { ...(raw ?? {}), [`${effect}.${key}`]: value };
}

/** The CSS variables the haze effect reads from the root or the pane. */
export function gradientBlurCssVars(
  effect: NewThreadBackgroundEffect,
  raw: Record<string, number | string> | null | undefined,
): Record<string, string> {
  if (effect !== "gradient-blur") return {};
  const params = normalizeEffectParams(effect, raw);
  return {
    "--gradient-blur-soft": `${params.soft}px`,
    "--gradient-blur-strong": `${params.strong}px`,
  };
}
