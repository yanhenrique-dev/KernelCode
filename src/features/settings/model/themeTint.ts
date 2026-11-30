import { isHexColor } from "../../../shared/lib/colorUtils";
import {
  readNumber,
  readString,
  removeString,
  writeNumber,
  writeString,
} from "./storage";

export const ACCENT_COLOR_KEY = "kernelcode.accentColor";
export const THEME_HUE_KEY = "kernelcode.themeHue";
export const THEME_SATURATION_KEY = "kernelcode.themeSaturation";
export const THEME_DARK_LIGHTNESS_KEY = "kernelcode.themeDarkLightness";
export const ACCENT_COLOR_DEFAULT = null;
export const THEME_HUE_MIN = 0;
export const THEME_HUE_MAX = 360;
export const THEME_HUE_DEFAULT = 240;

export const THEME_SATURATION_MIN = 0;
export const THEME_SATURATION_MAX = 100;
export const THEME_SATURATION_DEFAULT = 0;

export const THEME_DARK_LIGHTNESS_MIN = 0;
export const THEME_DARK_LIGHTNESS_MAX = 30;
export const THEME_DARK_LIGHTNESS_DEFAULT = 9;
export function clamp(value: number, min: number, max: number): number {
  // Math.min/max pass NaN straight through, which would paint "NaN" into CSS
  // and write "NaN" to storage; a non-finite reading falls back to the floor.
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : min;
}

function normalizeAccentColor(value: unknown): string | null {
  return typeof value === "string" && isHexColor(value)
    ? value.toLowerCase()
    : ACCENT_COLOR_DEFAULT;
}

function accentForeground(color: string): "#000000" | "#ffffff" {
  const channels = [1, 3, 5].map((offset) => {
    const value = Number.parseInt(color.slice(offset, offset + 2), 16) / 255;
    return value <= 0.04045
      ? value / 12.92
      : Math.pow((value + 0.055) / 1.055, 2.4);
  });
  const luminance =
    0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  return luminance > 0.179 ? "#000000" : "#ffffff";
}

export function loadAccentColor(): string | null {
  return normalizeAccentColor(readString(ACCENT_COLOR_KEY));
}

export function saveAccentColor(value: string | null): void {
  const next = normalizeAccentColor(value);
  if (next == null) removeString(ACCENT_COLOR_KEY);
  else writeString(ACCENT_COLOR_KEY, next);
}

export function applyAccentColor(value: string | null): string | null {
  const next = normalizeAccentColor(value);
  document.documentElement.classList.toggle("has-user-accent", next != null);
  if (next == null) {
    document.documentElement.style.removeProperty("--user-accent-color");
    document.documentElement.style.removeProperty("--user-accent-foreground");
    return next;
  }
  document.documentElement.style.setProperty("--user-accent-color", next);
  document.documentElement.style.setProperty(
    "--user-accent-foreground",
    accentForeground(next),
  );
  return next;
}

export function loadThemeHue(): number {
  return Math.round(
    clamp(
      readNumber(THEME_HUE_KEY) ?? THEME_HUE_DEFAULT,
      THEME_HUE_MIN,
      THEME_HUE_MAX,
    ),
  );
}

export function saveThemeHue(value: number): void {
  writeNumber(
    THEME_HUE_KEY,
    Math.round(clamp(value, THEME_HUE_MIN, THEME_HUE_MAX)),
  );
}

export function loadThemeSaturation(): number {
  return Math.round(
    clamp(
      readNumber(THEME_SATURATION_KEY) ?? THEME_SATURATION_DEFAULT,
      THEME_SATURATION_MIN,
      THEME_SATURATION_MAX,
    ),
  );
}

export function saveThemeSaturation(value: number): void {
  writeNumber(
    THEME_SATURATION_KEY,
    Math.round(clamp(value, THEME_SATURATION_MIN, THEME_SATURATION_MAX)),
  );
}

export function loadThemeDarkLightness(): number {
  return Math.round(
    clamp(
      readNumber(THEME_DARK_LIGHTNESS_KEY) ?? THEME_DARK_LIGHTNESS_DEFAULT,
      THEME_DARK_LIGHTNESS_MIN,
      THEME_DARK_LIGHTNESS_MAX,
    ),
  );
}

export function saveThemeDarkLightness(value: number): void {
  writeNumber(
    THEME_DARK_LIGHTNESS_KEY,
    Math.round(
      clamp(value, THEME_DARK_LIGHTNESS_MIN, THEME_DARK_LIGHTNESS_MAX),
    ),
  );
}

/**
 * The inset layout has a fixed, neutral tint and hides the tint controls, so
 * the saved ones wait for the classic layout rather than tinting its menus
 * and dialogs.
 */
function insetLayoutApplied(): boolean {
  return document.documentElement.classList.contains("layout-inset");
}

export function applyThemeDarkLightness(value: number): number {
  const next = Math.round(
    clamp(value, THEME_DARK_LIGHTNESS_MIN, THEME_DARK_LIGHTNESS_MAX),
  );
  document.documentElement.style.setProperty(
    "--theme-dark-lightness",
    `${insetLayoutApplied() ? THEME_DARK_LIGHTNESS_DEFAULT : next}%`,
  );
  return next;
}

export function applyThemeTint(
  hue: number,
  saturation: number,
): { hue: number; saturation: number } {
  const nextHue = Math.round(clamp(hue, THEME_HUE_MIN, THEME_HUE_MAX));
  const nextSaturation = Math.round(
    clamp(saturation, THEME_SATURATION_MIN, THEME_SATURATION_MAX),
  );
  const inset = insetLayoutApplied();
  document.documentElement.style.setProperty(
    "--theme-hue",
    String(inset ? THEME_HUE_DEFAULT : nextHue),
  );
  document.documentElement.style.setProperty(
    "--theme-saturation",
    `${inset ? THEME_SATURATION_DEFAULT : nextSaturation}%`,
  );
  return { hue: nextHue, saturation: nextSaturation };
}
