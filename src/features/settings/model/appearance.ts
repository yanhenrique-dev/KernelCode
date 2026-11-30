import { hslToRgb, type Rgb } from "../../../shared/lib/colorUtils";
import type { LocaleKey, Translate } from "../../../shared/lib/locale";
import {
  defineFlagPref,
  subscribeToStorageKeys,
} from "./prefFactory";
import { enTranslate } from "./translate";
import type { NewThreadBackgroundEffect } from "./backgroundEffectType";
import {
  chatBackgroundAssetUrl,
  setWindowBackgroundBlur,
  setWindowGlass,
} from "./appearanceBridge";
import {
  readJson,
  readNumber,
  readString,
  removeString,
  writeJson,
  writeNumber,
  writeString,
} from "./storage";
import { applyUiScale, loadUiScale } from "./uiScale";
import {
  WORKSPACE_THEME_DEFAULT,
  WORKSPACE_THEME_VARIABLE_NAMES,
  isWorkspaceThemeId,
  workspaceTheme,
  workspaceThemeVariables,
  type WorkspaceThemeId,
} from "./workspaceThemes";
import {
  applyPreparedNewThreadBackground,
  clearPreparedNewThreadBackground,
} from "./newThreadBackgroundEffects";
import {
  CHAT_BACKGROUND_CONFIG_KEY,
  CHAT_BACKGROUND_EMPTY_OPACITY_DEFAULT,
  CHAT_BACKGROUND_FADE_DEFAULT,
  CHAT_BACKGROUND_FIXED_ON_SPLIT_DEFAULT,
  CHAT_BACKGROUND_OPACITY_MAX,
  CHAT_BACKGROUND_OPACITY_MIN,
  CHAT_BACKGROUND_SCOPE_DEFAULT,
  CHAT_BACKGROUND_SESSION_OPACITY_DEFAULT,
  type BackgroundAdjust,
  type BackgroundEffectMotion,
  type BackgroundFit,
  type BackgroundSource,
  type ChatBackgroundConfig,
} from "./chatBackground/config";
import { gradientBlurCssVars } from "./chatBackground/effectParams";
import { backgroundSourceCss } from "./chatBackground/sources";
import {
  loadGlobalChatBackground,
  replaceGlobalChatBackground,
  saveGlobalChatBackground,
} from "./chatBackground/legacy";
import {
  PROFILES_KEY,
  loadProfileStore,
  scheduledProfileId,
} from "./chatBackground/profiles";
import {
  cssAdjustPropertiesForEffect,
  normalizeRenderAdjust,
  toBackgroundAdjust,
  type RenderAdjust,
} from "./chatBackground/adjust";
import {
  BACKGROUND_LAYOUT_DEFAULT,
  chatBackgroundLayoutStyle,
  type BackgroundLayout,
} from "./chatBackground/layout";

export type { NewThreadBackgroundEffect } from "./backgroundEffectType";

export {
  CHAT_BACKGROUND_EMPTY_OPACITY_DEFAULT,
  CHAT_BACKGROUND_FADE_DEFAULT,
  CHAT_BACKGROUND_FIXED_ON_SPLIT_DEFAULT,
  CHAT_BACKGROUND_OPACITY_DEFAULT,
  CHAT_BACKGROUND_OPACITY_MAX,
  CHAT_BACKGROUND_OPACITY_MIN,
  CHAT_BACKGROUND_SCOPE_DEFAULT,
  CHAT_BACKGROUND_SESSION_OPACITY_DEFAULT,
} from "./chatBackground/config";

import {
  ACCENT_COLOR_KEY,
  applyAccentColor,
  applyThemeDarkLightness,
  applyThemeTint,
  clamp,
  loadAccentColor,
  loadThemeDarkLightness,
  loadThemeHue,
  loadThemeSaturation,
  THEME_DARK_LIGHTNESS_DEFAULT,
  THEME_DARK_LIGHTNESS_KEY,
  THEME_HUE_DEFAULT,
  THEME_HUE_KEY,
  THEME_SATURATION_DEFAULT,
  THEME_SATURATION_KEY,
} from "./themeTint";
export {
  ACCENT_COLOR_DEFAULT,
  applyAccentColor,
  applyThemeDarkLightness,
  applyThemeTint,
  loadAccentColor,
  loadThemeDarkLightness,
  loadThemeHue,
  loadThemeSaturation,
  saveAccentColor,
  saveThemeDarkLightness,
  saveThemeHue,
  saveThemeSaturation,
  THEME_DARK_LIGHTNESS_DEFAULT,
  THEME_DARK_LIGHTNESS_MAX,
  THEME_DARK_LIGHTNESS_MIN,
  THEME_HUE_DEFAULT,
  THEME_HUE_MAX,
  THEME_HUE_MIN,
  THEME_SATURATION_DEFAULT,
  THEME_SATURATION_MAX,
  THEME_SATURATION_MIN,
} from "./themeTint";

const OPACITY_KEY = "kernelcode.sidebarOpacity";
const INTERFACE_BLUR_KEY = "kernelcode.interfaceBlur";
const PROJECT_RAIL_OPEN_KEY = "kernelcode.projectRailOpen";
const SESSION_SIDEBAR_OPEN_KEY = "kernelcode.sessionSidebarOpen";
const RIGHT_PANEL_OPEN_KEY = "kernelcode.rightPanelOpen";
const RIGHT_PANEL_TAB_KEY = "kernelcode.rightPanelTab";
const RIGHT_PANEL_TAB_ORDER_KEY = "kernelcode.rightPanelTabOrder";
const RIGHT_PANEL_WIDTH_KEY = "kernelcode.rightPanelWidth";
const BODY_KEY = "kernelcode.bodyGlass";
const INSET_LAYOUT_KEY = "kernelcode.insetLayout";
const INSET_GLASS_KEY = "kernelcode.insetGlass";
const SCHEME_KEY = "kernelcode.colorScheme";
const WORKSPACE_THEME_KEY = "kernelcode.workspaceTheme";
const SIDEBAR_TAB_ORDER_KEY = "kernelcode.sidebarTabOrder";
const PROJECT_RAIL_WIDTH_KEY = "kernelcode.projectRailWidth";
const TRANSCRIPT_LAYOUT_KEY = "kernelcode.transcriptLayout";
const TRANSCRIPT_ANCHOR_KEY = "kernelcode.transcriptAnchor";
const CHANGES_VIEW_KEY = "kernelcode.changesView";
const DIFF_PALETTE_KEY = "kernelcode.diffPalette";
const SHOW_EXCLUDED_FILES_KEY = "kernelcode.showExcludedFiles";
let chatBackgroundRevision = Date.now();
let frostSyncFrame = 0;

/** Changes when the global background image is rewritten on disk. */
export function chatBackgroundImageRevision(): number {
  return chatBackgroundRevision;
}
let nativeGlassReady = false;
let glassFadeTimer: number | undefined;
let glassSyncGeneration = 0;
let kdeBlurActive = false;
let kdeBlurSupported = false;
let kdeBlurRequested = false;
let kdeBlurSyncGeneration = 0;

const KDE_BLUR_CHANGE_EVENT = "kernelcode:kde-blur-change";

/** Whether KWin currently has the background effect on for this window. */
export function isKdeBlurActive(): boolean {
  return kdeBlurActive;
}

/** Whether KWin accepted the effect at least once, so the toggle can stay usable. */
export function isKdeBlurSupported(): boolean {
  return kdeBlurSupported;
}

export function subscribeKdeBlur(listener: () => void) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(KDE_BLUR_CHANGE_EVENT, listener);
  return () => window.removeEventListener(KDE_BLUR_CHANGE_EVENT, listener);
}

const CHAT_BACKGROUND_PATH_CHANGE_EVENT =
  "kernelcode:chat-background-path-change";
const CHAT_BACKGROUND_LAYOUT_CHANGE_EVENT =
  "kernelcode:chat-background-layout-change";
let chatBackgroundLayoutRevision = 0;

export function chatBackgroundLayoutRevisionValue() {
  return chatBackgroundLayoutRevision;
}

export function subscribeChatBackgroundLayout(listener: () => void) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(CHAT_BACKGROUND_LAYOUT_CHANGE_EVENT, listener);
  return () =>
    window.removeEventListener(CHAT_BACKGROUND_LAYOUT_CHANGE_EVENT, listener);
}

function notifyChatBackgroundLayout() {
  chatBackgroundLayoutRevision += 1;
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(CHAT_BACKGROUND_LAYOUT_CHANGE_EVENT));
  }
}

export type ColorScheme = "dark" | "light";
export type ThemePreference = ColorScheme | "system";
export type TranscriptLayout = "full" | "chat";
export type ChatBackgroundScope = "empty" | "all";
export type ChangesView = "list" | "tree";
export type DiffPalette = "default" | "colorblind" | "high-contrast";

export const NEW_THREAD_BACKGROUND_EFFECTS: readonly NewThreadBackgroundEffect[] =
  ["none", "dither", "ascii", "halftone", "scanlines", "gradient-blur"];

export const NEW_THREAD_BACKGROUND_EFFECT_DEFAULT: NewThreadBackgroundEffect =
  "none";

export const NEW_THREAD_BACKGROUND_EFFECT_LABEL: Record<
  NewThreadBackgroundEffect,
  LocaleKey
> = {
  none: "project.bg.effect.none",
  dither: "project.bg.effect.dither",
  ascii: "project.bg.effect.ascii",
  halftone: "project.bg.effect.halftone",
  scanlines: "project.bg.effect.scanlines",
  "gradient-blur": "project.bg.effect.gradient-blur",
};

/** Catalog key of the effect's one-line explanation. */
export const NEW_THREAD_BACKGROUND_EFFECT_DESCRIPTION: Record<
  NewThreadBackgroundEffect,
  LocaleKey
> = {
  none: "project.bg.effect.none.description",
  dither: "project.bg.effect.dither.description",
  ascii: "project.bg.effect.ascii.description",
  halftone: "project.bg.effect.halftone.description",
  scanlines: "project.bg.effect.scanlines.description",
  "gradient-blur": "project.bg.effect.gradient_blur.description",
};

export function newThreadBackgroundEffectLabel(
  effect: NewThreadBackgroundEffect,
  tr: Translate = enTranslate,
): string {
  return tr(NEW_THREAD_BACKGROUND_EFFECT_LABEL[effect]);
}

export function newThreadBackgroundEffectDescription(
  effect: NewThreadBackgroundEffect,
  tr: Translate = enTranslate,
): string {
  return tr(NEW_THREAD_BACKGROUND_EFFECT_DESCRIPTION[effect]);
}

export const THEME_PREFERENCE_DEFAULT: ThemePreference = "dark";


/** Fired on `window` whenever the color scheme flips (detail: ColorScheme). */
export const SCHEME_CHANGE_EVENT = "kernelcode:schemechange";

export const TRANSCRIPT_LAYOUT_DEFAULT: TranscriptLayout = "full";

const CHANGES_VIEW_DEFAULT: ChangesView = "list";

export const DIFF_PALETTE_DEFAULT: DiffPalette = "default";

export const TRANSCRIPT_ANCHOR_DEFAULT = true;

/** Fired on `window` whenever prompt-to-top anchoring flips (detail: boolean). */
export const TRANSCRIPT_ANCHOR_CHANGE_EVENT =
  "kernelcode:transcriptanchorchange";

/** Fired on `window` whenever the transcript layout flips (detail: TranscriptLayout). */
export const TRANSCRIPT_LAYOUT_CHANGE_EVENT =
  "kernelcode:transcriptlayoutchange";

export const SHOW_EXCLUDED_FILES_DEFAULT = false;

/** Fired on `window` whenever the explorer excluded-files setting flips (detail: boolean). */
const SHOW_EXCLUDED_FILES_CHANGE_EVENT = "kernelcode:showexcludedfileschange";

export type SidebarTabId = "files" | "sessions" | "changes" | "inbox";

const DEFAULT_SIDEBAR_TAB_ORDER: SidebarTabId[] = [
  "sessions",
  "inbox",
  "files",
  "changes",
];

export const SIDEBAR_OPACITY_MIN = 0.15;
export const SIDEBAR_OPACITY_MAX = 1;
export const SIDEBAR_OPACITY_DEFAULT = 0.85;

/** Backdrop blur of the surfaces inside the window: popovers, notices,
 * pickers and dialogs. Independent from the window blur above. */
export const INTERFACE_BLUR_MIN = 0;
export const INTERFACE_BLUR_MAX = 48;
export const INTERFACE_BLUR_DEFAULT = 24;

export const PROJECT_RAIL_WIDTH_MIN = 180;
export const PROJECT_RAIL_WIDTH_MAX = 360;
export const PROJECT_RAIL_WIDTH_DEFAULT = 200;

export const RIGHT_PANEL_WIDTH_MIN = 220;
export const RIGHT_PANEL_WIDTH_MAX = 640;
export const RIGHT_PANEL_WIDTH_DEFAULT = 288;

export const BODY_GLASS_DEFAULT = false;

export const INSET_LAYOUT_DEFAULT = false;
export const INSET_GLASS_DEFAULT = true;

/** Fired on `window` when the inset layout setting flips. */
const INSET_LAYOUT_CHANGE_EVENT = "kernelcode:inset-layout-change";

function insetLayoutActive(): boolean {
  return document.documentElement.classList.contains("layout-inset");
}

/** The glass switch of the layout currently on screen. */
function currentGlassEnabled(): boolean {
  return insetLayoutActive() || loadInsetLayout()
    ? loadInsetGlass()
    : loadBodyGlass();
}

export function loadWorkspaceTheme(): WorkspaceThemeId {
  const raw = readString(WORKSPACE_THEME_KEY);
  return isWorkspaceThemeId(raw) ? raw : WORKSPACE_THEME_DEFAULT;
}

export function saveWorkspaceTheme(value: WorkspaceThemeId) {
  if (!isWorkspaceThemeId(value)) return;
  if (value === WORKSPACE_THEME_DEFAULT) removeString(WORKSPACE_THEME_KEY);
  else writeString(WORKSPACE_THEME_KEY, value);
}

/**
 * The theme on the page. The native tint reads this rather than storage:
 * Settings applies a theme before saving it, and a stored read would tint
 * the window with the previous theme until the next apply.
 */
let appliedWorkspaceTheme: WorkspaceThemeId = WORKSPACE_THEME_DEFAULT;

/** Sets both schemes' palettes at once; the stylesheet picks one by class, so
 * a scheme flip needs no reapply. Only the inset layout reads them. */
export function applyWorkspaceTheme(value: WorkspaceThemeId) {
  const next = isWorkspaceThemeId(value) ? value : WORKSPACE_THEME_DEFAULT;
  appliedWorkspaceTheme = next;
  const root = document.documentElement;
  for (const name of WORKSPACE_THEME_VARIABLE_NAMES)
    root.style.removeProperty(name);
  for (const [name, color] of Object.entries(workspaceThemeVariables(next)))
    root.style.setProperty(name, color);
  root.classList.toggle(
    "has-workspace-theme",
    next !== WORKSPACE_THEME_DEFAULT,
  );
  return next;
}

function hexToRgb(hex: string): Rgb {
  const value = Number.parseInt(hex.slice(1), 16);
  return { r: (value >> 16) & 255, g: (value >> 8) & 255, b: value & 255 };
}

// Only storage keys belong here: the *_DEFAULT constants are values, never
// localStorage keys, and can never arrive in a StorageEvent.
const THEME_KEYS = new Set([
  ACCENT_COLOR_KEY,
  WORKSPACE_THEME_KEY,
  THEME_HUE_KEY,
  THEME_SATURATION_KEY,
  THEME_DARK_LIGHTNESS_KEY,
  SCHEME_KEY,
]);

function applyStoredTheme() {
  applyAccentColor(loadAccentColor());
  applyThemeTint(loadThemeHue(), loadThemeSaturation());
  applyThemeDarkLightness(loadThemeDarkLightness());
  applyWorkspaceTheme(loadWorkspaceTheme());
  applyThemePreference(loadThemePreference());
}

const CHAT_BACKGROUND_STORAGE_KEYS = new Set<string>([
  CHAT_BACKGROUND_CONFIG_KEY,
  PROFILES_KEY,
]);

let chatBackgroundStorageTimer: number | undefined;

/** Another window changed the background: coalesce a burst into one apply. */
function scheduleChatBackgroundStorageSync() {
  if (chatBackgroundStorageTimer !== undefined) return;
  chatBackgroundStorageTimer = window.setTimeout(() => {
    chatBackgroundStorageTimer = undefined;
    applyChatBackgroundLayout(loadChatBackgroundLayout());
    applyChatBackground(loadChatBackgroundSource());
    applyChatBackgroundMotion(loadChatBackgroundMotion());
    applyChatBackgroundFixedOnSplit(loadChatBackgroundFixedOnSplit());
    applyChatBackgroundAdjust(loadChatBackgroundAdjust(), undefined, false);
    applyChatBackgroundEmptyOpacity(loadChatBackgroundEmptyOpacity());
    applyChatBackgroundSessionOpacity(loadChatBackgroundSessionOpacity());
    applyChatBackgroundFade(loadChatBackgroundFade());
    applyChatBackgroundScope(loadChatBackgroundScope());
  }, 120);
}

export function initAppearance() {
  document.documentElement.classList.toggle(
    "kde-blur-on",
    currentGlassEnabled(),
  );
  applyStoredTheme();
  watchSystemColorScheme();
  // Settings applies a theme change only to its own window. Other windows
  // hear about it through the storage event, which never fires in the
  // window that wrote the value.
  window.addEventListener("storage", (event) => {
    if (event.key === null || THEME_KEYS.has(event.key)) applyStoredTheme();
    if (event.key === null || event.key === OPACITY_KEY)
      applySidebarOpacity(loadSidebarOpacity());
    if (event.key === null || event.key === INTERFACE_BLUR_KEY)
      applyInterfaceBlur(loadInterfaceBlur());
    if (
      event.key === null ||
      event.key === BODY_KEY ||
      event.key === INSET_GLASS_KEY
    )
      applyBodyGlass(loadBodyGlass());
    if (event.key === null || event.key === INSET_LAYOUT_KEY)
      applyInsetLayout(loadInsetLayout());
    if (event.key === null || CHAT_BACKGROUND_STORAGE_KEYS.has(event.key))
      scheduleChatBackgroundStorageSync();
  });
  applySidebarOpacity(loadSidebarOpacity());
  applyInterfaceBlur(loadInterfaceBlur());
  applyBodyGlass(loadBodyGlass());
  applyChatBackgroundLayout(loadChatBackgroundLayout());
  applyChatBackground(loadChatBackgroundSource());
  applyChatBackgroundMotion(loadChatBackgroundMotion());
  applyChatBackgroundFixedOnSplit(loadChatBackgroundFixedOnSplit());
  applyChatBackgroundAdjust(loadChatBackgroundAdjust(), undefined, false);
  applyChatBackgroundEmptyOpacity(loadChatBackgroundEmptyOpacity());
  applyChatBackgroundSessionOpacity(loadChatBackgroundSessionOpacity());
  applyChatBackgroundFade(loadChatBackgroundFade());
  applyChatBackgroundScope(loadChatBackgroundScope());
  applyDiffPalette(loadDiffPalette());
  void applyUiScale(loadUiScale());
  initChatBackgroundProfileSchedule();
}

function isThemePreference(value: unknown): value is ThemePreference {
  return value === "dark" || value === "light" || value === "system";
}

export function loadThemePreference(): ThemePreference {
  const raw = readString(SCHEME_KEY);
  return isThemePreference(raw) ? raw : THEME_PREFERENCE_DEFAULT;
}

export function saveThemePreference(value: ThemePreference) {
  if (isThemePreference(value)) writeString(SCHEME_KEY, value);
}

function systemQuery(): MediaQueryList | null {
  if (typeof window === "undefined" || !window.matchMedia) return null;
  return window.matchMedia("(prefers-color-scheme: light)");
}

function systemColorScheme(): ColorScheme {
  return systemQuery()?.matches ? "light" : "dark";
}

export function resolveColorScheme(value: ThemePreference): ColorScheme {
  return value === "system" ? systemColorScheme() : value;
}

export function isLightScheme(): boolean {
  return document.documentElement.classList.contains("theme-light");
}

export function applyThemePreference(value: ThemePreference): ColorScheme {
  const next = resolveColorScheme(value);
  const root = document.documentElement;
  const changed = root.classList.contains("theme-light") !== (next === "light");
  root.classList.toggle("theme-light", next === "light");
  // Cross-window theme storage events land here for every theme key, accent
  // and tint included. Repainting the background on all of them flickers it.
  if (!changed) return next;
  if (nativeGlassReady) syncNativeGlass(next);
  window.dispatchEvent(
    new CustomEvent<ColorScheme>(SCHEME_CHANGE_EVENT, { detail: next }),
  );
  const backgroundPath = loadChatBackgroundPath();
  if (backgroundPath && root.classList.contains("has-chat-background")) {
    renderChatBackground({ path: backgroundPath });
  }
  return next;
}

/** The page colour, also used by the native glass tint. */
function opaqueWindowBackground(): Rgb {
  if (insetLayoutActive()) {
    const theme = workspaceTheme(appliedWorkspaceTheme);
    return hexToRgb((isLightScheme() ? theme.light : theme.dark).surface);
  }
  const style = getComputedStyle(document.documentElement);
  const read = (name: string, fallback: number) => {
    const value = Number.parseFloat(style.getPropertyValue(name));
    return Number.isFinite(value) ? value : fallback;
  };
  const lightness = read(
    "--background-lightness",
    THEME_DARK_LIGHTNESS_DEFAULT,
  );
  return hslToRgb(
    read("--theme-hue", THEME_HUE_DEFAULT),
    read("--theme-saturation", THEME_SATURATION_DEFAULT),
    lightness,
  );
}

/** How long the page takes to reach opaque, from the same token the CSS uses. */
function glassFadeMs(): number {
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue("--motion-feedback-duration")
    .trim();
  const milliseconds =
    Number.parseFloat(value) * (value.endsWith("ms") ? 1 : 1000);
  return Number.isFinite(milliseconds) ? Math.max(0, milliseconds) : 0;
}

/**
 * `has-native-glass` follows the window, not the platform: Linux can turn glass
 * off in dark mode too. Whichever side moves second has to wait for the other,
 * or one of them shows through the gap - so entering glass settles the window
 * first, and leaving it fades the page first. A call that a newer one has
 * overtaken is dropped rather than left to settle last.
 */
export function syncNativeGlass(scheme: ColorScheme) {
  // The inset layout only becomes translucent once KWin accepts the blur;
  // otherwise the desktop would show through a window with no blur at all.
  // Honor its saved glass choice before the shell's CSS class arrives too:
  // launch and theme refreshes must not fall back to classic glass.
  const inset = insetLayoutActive() || loadInsetLayout();
  const enabled =
    scheme === "dark" &&
    (inset ? loadInsetGlass() && kdeBlurActive : loadBodyGlass());
  const root = document.documentElement;
  const generation = ++glassSyncGeneration;
  const setWindow = () =>
    setWindowGlass(enabled, opaqueWindowBackground()).catch(() => {});

  if (glassFadeTimer !== undefined) {
    window.clearTimeout(glassFadeTimer);
    glassFadeTimer = undefined;
  }

  if (enabled) {
    void setWindow().then(() => {
      if (generation === glassSyncGeneration) {
        root.classList.add("has-native-glass");
      }
    });
    return;
  }

  root.classList.remove("has-native-glass");
  glassFadeTimer = window.setTimeout(() => {
    glassFadeTimer = undefined;
    void setWindow();
  }, glassFadeMs());
}

/** Applies native transparency once the opaque launch cover can be removed. */
export function activateWindowAppearance() {
  nativeGlassReady = true;
  syncNativeGlass(isLightScheme() ? "light" : "dark");
  // The window only exists now, and blur needs a realized Wayland surface.
  // In the inset layout, probe support even while transparency is off so the
  // toggle is not locked out after the user turns it off once.
  if (insetLayoutActive() || loadInsetLayout()) {
    applyKdeBlur(true);
    if (!loadInsetGlass()) applyKdeBlur(false);
  } else {
    applyKdeBlur(currentGlassEnabled());
  }
}

/** Keeps the "system" preference in sync when the OS flips appearance. */
export function watchSystemColorScheme() {
  const query = systemQuery();
  if (!query) return;
  query.addEventListener("change", () => {
    const preference = loadThemePreference();
    if (preference === "system") applyThemePreference(preference);
  });
}

export function loadSidebarOpacity(): number {
  return clamp(
    readNumber(OPACITY_KEY) ?? SIDEBAR_OPACITY_DEFAULT,
    SIDEBAR_OPACITY_MIN,
    SIDEBAR_OPACITY_MAX,
  );
}

export function saveSidebarOpacity(value: number) {
  writeNumber(
    OPACITY_KEY,
    clamp(value, SIDEBAR_OPACITY_MIN, SIDEBAR_OPACITY_MAX),
  );
}

export function applySidebarOpacity(value: number) {
  const next = clamp(value, SIDEBAR_OPACITY_MIN, SIDEBAR_OPACITY_MAX);
  document.documentElement.style.setProperty("--sidebar-opacity", String(next));
  return next;
}

export function loadInterfaceBlur(): number {
  return Math.round(
    clamp(
      readNumber(INTERFACE_BLUR_KEY) ?? INTERFACE_BLUR_DEFAULT,
      INTERFACE_BLUR_MIN,
      INTERFACE_BLUR_MAX,
    ),
  );
}

export function saveInterfaceBlur(value: number) {
  writeNumber(
    INTERFACE_BLUR_KEY,
    Math.round(clamp(value, INTERFACE_BLUR_MIN, INTERFACE_BLUR_MAX)),
  );
}

/**
 * The glass surfaces use Tailwind's `backdrop-blur-xl`, which reads
 * `--blur-xl`. Overriding the variable on the root repaints every popover,
 * toast, picker and dialog at once, without touching the window blur.
 */
export function applyInterfaceBlur(value: number) {
  const next = Math.round(clamp(value, INTERFACE_BLUR_MIN, INTERFACE_BLUR_MAX));
  const root = document.documentElement;
  root.style.setProperty("--blur-xl", `${next}px`);
  // The composer frost reads its own variable: it must follow the interface
  // slider without dragging the window glass along.
  root.style.setProperty("--frost-blur", `${next}px`);
  // Zero is not "no blur, same glass": a translucent card with nothing behind
  // it just lets the transcript read through its own text. Those surfaces turn
  // solid at that value instead.
  root.toggleAttribute("data-frost-solid", next === 0);
  // WebKitGTK recomposites a backdrop-filter only when the surface's own style
  // changes; a custom property on the root alone can leave the previous blur
  // painted. Re-declare the filter on those surfaces for one frame.
  root.classList.remove("frost-blur-sync");
  void root.offsetWidth;
  root.classList.add("frost-blur-sync");
  cancelAnimationFrame(frostSyncFrame);
  frostSyncFrame = window.requestAnimationFrame(() => {
    root.classList.remove("frost-blur-sync");
  });
  return next;
}

function setKdeBlurSupported(value: boolean) {
  if (kdeBlurSupported === value) return;
  kdeBlurSupported = value;
  if (typeof window !== "undefined")
    window.dispatchEvent(new Event(KDE_BLUR_CHANGE_EVENT));
}

function setKdeBlurActive(value: boolean) {
  if (kdeBlurActive === value) return;
  kdeBlurActive = value;
  if (typeof window !== "undefined")
    window.dispatchEvent(new Event(KDE_BLUR_CHANGE_EVENT));
  if (nativeGlassReady) syncNativeGlass(isLightScheme() ? "light" : "dark");
}

/** KWin owns the radius; this only says whether the window asks for blur. */
export function applyKdeBlur(value: boolean) {
  document.documentElement.classList.toggle("kde-blur-on", value);
  const generation = ++kdeBlurSyncGeneration;
  if (!value) {
    const requested = kdeBlurRequested;
    kdeBlurRequested = false;
    setKdeBlurActive(false);
    // Removing the effect is what actually stops KWin from blurring the
    // surface; turning off the CSS class only stops the app from asking.
    if (requested) {
      void setWindowBackgroundBlur(false).catch(() => undefined);
    }
    return value;
  }
  kdeBlurRequested = true;
  void setWindowBackgroundBlur(true)
    .then((active) => {
      if (active === true) setKdeBlurSupported(true);
      if (generation === kdeBlurSyncGeneration)
        setKdeBlurActive(active === true);
    })
    .catch(() => {
      if (generation === kdeBlurSyncGeneration) setKdeBlurActive(false);
    });
  return value;
}

const bodyGlass = defineFlagPref({
  key: BODY_KEY,
  default: BODY_GLASS_DEFAULT,
});
export const loadBodyGlass = bodyGlass.load;
export const saveBodyGlass = bodyGlass.save;

/** The single glass switch: main pane translucency plus KWin window blur. */
export function applyBodyGlass(value: boolean) {
  document.documentElement.classList.toggle("glass-body", value);
  applyKdeBlur(insetLayoutActive() ? loadInsetGlass() : value);
  return value;
}

const insetGlass = defineFlagPref({
  key: INSET_GLASS_KEY,
  default: INSET_GLASS_DEFAULT,
});
export const loadInsetGlass = insetGlass.load;
export const saveInsetGlass = insetGlass.save;

const insetLayout = defineFlagPref({
  key: INSET_LAYOUT_KEY,
  default: INSET_LAYOUT_DEFAULT,
  event: INSET_LAYOUT_CHANGE_EVENT,
});
export const loadInsetLayout = insetLayout.load;
export const saveInsetLayout = insetLayout.save;
export const subscribeInsetLayout = insetLayout.subscribe;

/** Only the main window has the inset shell, so only it applies the class. */
export function applyInsetLayout(value: boolean) {
  document.documentElement.classList.toggle("layout-inset", value);
  // Swaps between the fixed blur and tint and the user's own. Probe KWin
  // support when entering the inset layout, even with transparency off.
  if (value) {
    applyKdeBlur(true);
    if (!loadInsetGlass()) applyKdeBlur(false);
  } else {
    applyKdeBlur(currentGlassEnabled());
  }
  applyThemeTint(loadThemeHue(), loadThemeSaturation());
  applyThemeDarkLightness(loadThemeDarkLightness());
  if (nativeGlassReady) syncNativeGlass(isLightScheme() ? "light" : "dark");
  return value;
}

export function loadChatBackgroundSource(): BackgroundSource {
  return loadGlobalChatBackground().config.source ?? { kind: "none" };
}

export function saveChatBackgroundSource(source: BackgroundSource) {
  saveGlobalChatBackground({ v: 1, source });
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(CHAT_BACKGROUND_PATH_CHANGE_EVENT));
}

export function loadChatBackgroundPath(): string | null {
  const source = loadChatBackgroundSource();
  return source.kind === "image" ? source.path : null;
}

export function subscribeChatBackgroundPath(onStoreChange: () => void) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(CHAT_BACKGROUND_PATH_CHANGE_EVENT, onStoreChange);
  return () =>
    window.removeEventListener(
      CHAT_BACKGROUND_PATH_CHANGE_EVENT,
      onStoreChange,
    );
}

function applyCssChatBackground(
  css: string,
  effect: NewThreadBackgroundEffect,
  params: Record<string, number | string> = loadChatBackgroundEffectParams(),
) {
  const root = document.documentElement;
  clearPreparedNewThreadBackground();
  root.style.setProperty("--chat-background-image", css);
  for (const [property, value] of Object.entries(
    gradientBlurCssVars(effect, params),
  )) {
    root.style.setProperty(property, value);
  }
  root.classList.toggle(
    "chat-background-gradient-blur",
    effect === "gradient-blur",
  );
  root.classList.add("chat-background-effect-ready");
}

export function applyChatBackground(value: BackgroundSource | string | null) {
  const source: BackgroundSource =
    typeof value === "string"
      ? value
        ? { kind: "image", path: value }
        : { kind: "none" }
      : (value ?? { kind: "none" });
  const root = document.documentElement;
  const css = backgroundSourceCss(source);
  root.classList.toggle(
    "has-chat-background",
    source.kind === "image" || css !== null,
  );
  if (source.kind === "image") {
    chatBackgroundRevision += 1;
    renderChatBackground({ path: source.path });
    return source;
  }
  if (css) {
    applyCssChatBackground(
      css,
      loadNewThreadBackgroundEffect(),
      loadChatBackgroundEffectParams(),
    );
  } else {
    clearPreparedNewThreadBackground();
  }
  return source;
}

export function chatBackgroundSrc(path: string | null): string | null {
  return path ? chatBackgroundAssetUrl(path, chatBackgroundRevision) : null;
}

function isNewThreadBackgroundEffect(
  value: unknown,
): value is NewThreadBackgroundEffect {
  return NEW_THREAD_BACKGROUND_EFFECTS.some((effect) => effect === value);
}

export function loadNewThreadBackgroundEffect(): NewThreadBackgroundEffect {
  const effect = loadGlobalChatBackground().config.effect;
  return isNewThreadBackgroundEffect(effect)
    ? effect
    : NEW_THREAD_BACKGROUND_EFFECT_DEFAULT;
}

export function saveNewThreadBackgroundEffect(
  effect: NewThreadBackgroundEffect,
) {
  saveGlobalChatBackground({
    v: 1,
    effect: isNewThreadBackgroundEffect(effect)
      ? effect
      : NEW_THREAD_BACKGROUND_EFFECT_DEFAULT,
  });
}

export function loadChatBackgroundEffectParams(): Record<
  string,
  number | string
> {
  return loadGlobalChatBackground().config.effectParams ?? {};
}

/** Stores every effect's values, so switching effects keeps each one. */
export function saveChatBackgroundEffectParams(
  value: Record<string, number | string>,
  maxSide?: number,
) {
  saveGlobalChatBackground({ v: 1, effectParams: value });
  applyNewThreadBackgroundEffect(loadNewThreadBackgroundEffect(), maxSide);
  window.dispatchEvent(new Event(CHAT_BACKGROUND_PATH_CHANGE_EVENT));
}

/**
 * Background motion is retired. The accessor stays so saved configs and
 * profiles keep loading: whatever they stored, the background stays still.
 */
export function loadChatBackgroundMotion(): {
  kind: BackgroundEffectMotion;
  pauseWhenUnfocused: boolean;
} {
  return { kind: "none", pauseWhenUnfocused: true };
}

export function loadChatBackgroundFixedOnSplit(): boolean {
  return (
    loadGlobalChatBackground().config.fixedOnSplit ??
    CHAT_BACKGROUND_FIXED_ON_SPLIT_DEFAULT
  );
}

export function saveChatBackgroundFixedOnSplit(value: boolean) {
  saveGlobalChatBackground({ v: 1, fixedOnSplit: value });
  applyChatBackgroundFixedOnSplit(value);
}

/** The pane slide reads this at the start of each transition. */
export function applyChatBackgroundFixedOnSplit(value: boolean) {
  document.documentElement.dataset.chatBgFixedSplit = String(value);
}

const CHAT_BACKGROUND_MOTION_PAUSED = "chat-background-motion-paused";

let stopMotionFocusWatch: (() => void) | null = null;

/** `drift` and `noise` animate through CSS; `media` follows the file itself. */
export function applyChatBackgroundMotion(value: {
  kind: BackgroundEffectMotion;
  pauseWhenUnfocused: boolean;
}) {
  const root = document.documentElement;
  root.dataset.chatBgMotion = value.kind;
  root.dataset.chatBgPause = String(value.pauseWhenUnfocused);
  // The watcher runs even when the app-wide setting does not pause: a project
  // background can ask for it, and the stylesheet reads both attributes.
  stopMotionFocusWatch?.();
  const sync = () => {
    root.classList.toggle(CHAT_BACKGROUND_MOTION_PAUSED, !document.hasFocus());
  };
  window.addEventListener("focus", sync);
  window.addEventListener("blur", sync);
  stopMotionFocusWatch = () => {
    window.removeEventListener("focus", sync);
    window.removeEventListener("blur", sync);
  };
  sync();
  return value;
}

/** Writes the profile before touching the page, so a failed write (for
 * example, a future configuration) leaves the current background in place. */
export function applyChatBackgroundProfile(
  config: ChatBackgroundConfig,
): boolean {
  if (!replaceGlobalChatBackground(config)) return false;
  applyChatBackgroundLayout(loadChatBackgroundLayout());
  applyChatBackground(loadChatBackgroundSource());
  applyChatBackgroundMotion(loadChatBackgroundMotion());
  applyChatBackgroundFixedOnSplit(loadChatBackgroundFixedOnSplit());
  applyChatBackgroundAdjust(loadChatBackgroundAdjust(), undefined, false);
  applyChatBackgroundEmptyOpacity(loadChatBackgroundEmptyOpacity());
  applyChatBackgroundSessionOpacity(loadChatBackgroundSessionOpacity());
  applyChatBackgroundFade(loadChatBackgroundFade());
  applyChatBackgroundScope(loadChatBackgroundScope());
  window.dispatchEvent(new Event(CHAT_BACKGROUND_PATH_CHANGE_EVENT));
  return true;
}

let appliedScheduleProfileId: string | null = null;
let profileScheduleTimer: number | undefined;

/** Applies the scheduled profile only when the active slot changes, so a
 * manual choice survives until the next day/night or theme flip. */
export function syncScheduledChatBackground(force = false): boolean {
  const { profiles, schedule } = loadProfileStore();
  const now = new Date();
  const id = scheduledProfileId(schedule, profiles, {
    dark: resolveColorScheme(loadThemePreference()) === "dark",
    minutes: now.getHours() * 60 + now.getMinutes(),
  });
  if (!id) {
    appliedScheduleProfileId = null;
    return false;
  }
  if (!force && id === appliedScheduleProfileId) return false;
  const profile = profiles.find((entry) => entry.id === id);
  if (!profile) return false;
  const applied = applyChatBackgroundProfile(profile.config);
  if (applied) appliedScheduleProfileId = id;
  return applied;
}

export function initChatBackgroundProfileSchedule() {
  syncScheduledChatBackground();
  if (profileScheduleTimer !== undefined) return;
  profileScheduleTimer = window.setInterval(
    () => syncScheduledChatBackground(),
    60_000,
  );
  window.addEventListener(SCHEME_CHANGE_EVENT, () =>
    syncScheduledChatBackground(),
  );
}

type ChatBackgroundRenderInput = {
  path: string;
  effect?: NewThreadBackgroundEffect;
  adjust?: BackgroundAdjust | RenderAdjust;
  /** 512 while a control is dragged, 2048 at rest. */
  maxSide?: number;
  params?: Record<string, number | string>;
};

function renderChatBackground(input: ChatBackgroundRenderInput) {
  const {
    path,
    effect = loadNewThreadBackgroundEffect(),
    adjust = loadChatBackgroundAdjust(),
    maxSide,
    params = loadChatBackgroundEffectParams(),
  } = input;
  const src = chatBackgroundSrc(path);
  if (!src) return;
  if (effect === "gradient-blur") {
    for (const [property, value] of Object.entries(
      gradientBlurCssVars(effect, params),
    )) {
      document.documentElement.style.setProperty(property, value);
    }
  }
  void applyPreparedNewThreadBackground(
    `${path}?v=${chatBackgroundRevision}`,
    src,
    effect,
    isLightScheme(),
    { adjust, params, maxSide },
  );
}

export function applyNewThreadBackgroundEffect(
  effect: NewThreadBackgroundEffect,
  maxSide?: number,
) {
  const source = loadChatBackgroundSource();
  if (source.kind === "image") {
    renderChatBackground({
      path: source.path,
      effect,
      adjust: loadChatBackgroundAdjust(),
      maxSide,
      params: loadChatBackgroundEffectParams(),
    });
  } else {
    const css = backgroundSourceCss(source);
    if (css) {
      applyCssChatBackground(css, effect, loadChatBackgroundEffectParams());
    }
  }
  applyChatBackgroundAdjust(loadChatBackgroundAdjust(), undefined, false);
  return effect;
}

export function setNewThreadBackgroundEffect(
  effect: NewThreadBackgroundEffect,
) {
  saveNewThreadBackgroundEffect(effect);
  applyNewThreadBackgroundEffect(effect);
  window.dispatchEvent(new Event(CHAT_BACKGROUND_PATH_CHANGE_EVENT));
}

function applyChatBackgroundOpacityValue(variable: string, value: number) {
  const next = clamp(
    value,
    CHAT_BACKGROUND_OPACITY_MIN,
    CHAT_BACKGROUND_OPACITY_MAX,
  );
  document.documentElement.style.setProperty(variable, String(next));
  return next;
}

function clampBackgroundOpacity(value: number) {
  return clamp(value, CHAT_BACKGROUND_OPACITY_MIN, CHAT_BACKGROUND_OPACITY_MAX);
}

export function loadChatBackgroundEmptyOpacity(): number {
  return (
    loadGlobalChatBackground().config.opacity?.empty ??
    CHAT_BACKGROUND_EMPTY_OPACITY_DEFAULT
  );
}

export function saveChatBackgroundEmptyOpacity(value: number) {
  saveGlobalChatBackground({
    v: 1,
    opacity: { empty: clampBackgroundOpacity(value) },
  });
  notifyChatBackgroundLayout();
}

export function applyChatBackgroundEmptyOpacity(value: number) {
  return applyChatBackgroundOpacityValue(
    "--chat-background-empty-opacity",
    value,
  );
}

export function loadChatBackgroundSessionOpacity(): number {
  return (
    loadGlobalChatBackground().config.opacity?.session ??
    CHAT_BACKGROUND_SESSION_OPACITY_DEFAULT
  );
}

export function saveChatBackgroundSessionOpacity(value: number) {
  saveGlobalChatBackground({
    v: 1,
    opacity: { session: clampBackgroundOpacity(value) },
  });
  notifyChatBackgroundLayout();
}

export function applyChatBackgroundSessionOpacity(value: number) {
  return applyChatBackgroundOpacityValue(
    "--chat-background-session-opacity",
    value,
  );
}

export function loadChatBackgroundFade(): number {
  return loadGlobalChatBackground().config.fade ?? CHAT_BACKGROUND_FADE_DEFAULT;
}

export function saveChatBackgroundFade(value: number) {
  saveGlobalChatBackground({ v: 1, fade: clamp(value, 0, 1) });
}

export function applyChatBackgroundFade(value: number) {
  const next = clamp(value, 0, 1);
  document.documentElement.style.setProperty(
    "--chat-background-fade",
    String(next),
  );
  return next;
}

export function loadChatBackgroundScope(): ChatBackgroundScope {
  return (
    loadGlobalChatBackground().config.scope ?? CHAT_BACKGROUND_SCOPE_DEFAULT
  );
}

export function saveChatBackgroundScope(value: ChatBackgroundScope) {
  saveGlobalChatBackground({
    v: 1,
    scope: value === "empty" || value === "all" ? value : CHAT_BACKGROUND_SCOPE_DEFAULT,
  });
}

export function applyChatBackgroundScope(value: ChatBackgroundScope) {
  document.documentElement.classList.toggle(
    "chat-background-empty-only",
    value === "empty",
  );
  return value;
}

export function loadChatBackgroundLayout(): BackgroundLayout {
  const config = loadGlobalChatBackground().config;
  return {
    fit: config.fit ?? BACKGROUND_LAYOUT_DEFAULT.fit,
    zoom: config.zoom ?? BACKGROUND_LAYOUT_DEFAULT.zoom,
    focal: {
      x: config.focal?.x ?? BACKGROUND_LAYOUT_DEFAULT.focal.x,
      y: config.focal?.y ?? BACKGROUND_LAYOUT_DEFAULT.focal.y,
    },
    mirror: config.mirror ?? BACKGROUND_LAYOUT_DEFAULT.mirror,
  };
}

export function applyChatBackgroundLayout(layout: BackgroundLayout) {
  const root = document.documentElement;
  for (const [property, value] of Object.entries(
    chatBackgroundLayoutStyle(layout),
  )) {
    root.style.setProperty(property, value);
  }
  notifyChatBackgroundLayout();
  return layout;
}

export function loadChatBackgroundFit(): BackgroundFit {
  return loadChatBackgroundLayout().fit;
}

export function saveChatBackgroundFit(value: BackgroundFit) {
  saveGlobalChatBackground({ v: 1, fit: value });
  return applyChatBackgroundLayout(loadChatBackgroundLayout()).fit;
}

export function loadChatBackgroundZoom(): number {
  return loadChatBackgroundLayout().zoom;
}

export function saveChatBackgroundZoom(value: number) {
  saveGlobalChatBackground({ v: 1, zoom: clampZoom(value) });
  return applyChatBackgroundLayout(loadChatBackgroundLayout()).zoom;
}

export function loadChatBackgroundFocal(): { x: number; y: number } {
  return loadChatBackgroundLayout().focal;
}

export function saveChatBackgroundFocal(value: { x: number; y: number }) {
  saveGlobalChatBackground({
    v: 1,
    focal: {
      x: clampUnit(value.x),
      y: clampUnit(value.y),
    },
  });
  return applyChatBackgroundLayout(loadChatBackgroundLayout()).focal;
}

export function loadChatBackgroundMirror(): boolean {
  return loadChatBackgroundLayout().mirror;
}

export function saveChatBackgroundMirror(value: boolean) {
  saveGlobalChatBackground({ v: 1, mirror: value === true });
  return applyChatBackgroundLayout(loadChatBackgroundLayout()).mirror;
}

function clampZoom(value: number) {
  return clamp(Number.isFinite(value) ? value : 1, 1, 4);
}

function clampUnit(value: number) {
  return clamp(Number.isFinite(value) ? value : 0.5, 0, 1);
}

export function loadChatBackgroundAdjust(): BackgroundAdjust {
  return toBackgroundAdjust(loadGlobalChatBackground().config.adjust);
}

export function saveChatBackgroundAdjust(value: BackgroundAdjust) {
  const adjust = toBackgroundAdjust(value);
  saveGlobalChatBackground({ v: 1, adjust });
  return adjust;
}

/** Writes the CSS fallback and notifies the panes; no worker render. */
export function applyAdjustCss(
  value: BackgroundAdjust | RenderAdjust,
): RenderAdjust {
  const adjust = normalizeRenderAdjust(value);
  const effect = loadNewThreadBackgroundEffect();
  const root = document.documentElement;
  for (const [property, cssValue] of Object.entries(
    cssAdjustPropertiesForEffect(effect, adjust),
  )) {
    root.style.setProperty(property, cssValue);
  }
  notifyChatBackgroundLayout();
  return adjust;
}

/** Asks the worker for a fresh effect image with these adjustments. */
export function requestEffectRender(
  adjust: BackgroundAdjust | RenderAdjust,
  maxSide?: number,
) {
  const path = loadChatBackgroundPath();
  if (!path) return;
  renderChatBackground({
    path,
    effect: loadNewThreadBackgroundEffect(),
    adjust,
    maxSide,
  });
}

/** Applies the CSS fallback now and rerenders the worker effect when needed. */
export function applyChatBackgroundAdjust(
  value: BackgroundAdjust | RenderAdjust,
  maxSide?: number,
  rerender = true,
) {
  const adjust = applyAdjustCss(value);
  if (rerender) requestEffectRender(adjust, maxSide);
  return adjust;
}

function isDiffPalette(value: unknown): value is DiffPalette {
  return (
    value === "default" || value === "colorblind" || value === "high-contrast"
  );
}

export function loadDiffPalette(): DiffPalette {
  const raw = readString(DIFF_PALETTE_KEY);
  return isDiffPalette(raw) ? raw : DIFF_PALETTE_DEFAULT;
}

export function saveDiffPalette(value: DiffPalette) {
  if (isDiffPalette(value)) writeString(DIFF_PALETTE_KEY, value);
}

/** Swaps the diff color tokens in index.css via an html class. */
export function applyDiffPalette(value: DiffPalette) {
  const root = document.documentElement.classList;
  root.toggle("diff-palette-colorblind", value === "colorblind");
  root.toggle("diff-palette-high-contrast", value === "high-contrast");
  return value;
}

function isSidebarTabId(value: unknown): value is SidebarTabId {
  return (
    value === "files" ||
    value === "sessions" ||
    value === "changes" ||
    value === "inbox"
  );
}

const projectRailOpen = defineFlagPref({
  key: PROJECT_RAIL_OPEN_KEY,
  default: true,
});
export const loadProjectRailOpen = projectRailOpen.load;
export const saveProjectRailOpen = projectRailOpen.save;

const sessionSidebarOpen = defineFlagPref({
  key: SESSION_SIDEBAR_OPEN_KEY,
  default: true,
});
export const loadSessionSidebarOpen = sessionSidebarOpen.load;
export const saveSessionSidebarOpen = sessionSidebarOpen.save;

/** The inset layout's project tools beside the card. */
export type RightPanelTab = "files" | "changes" | "graph" | "tasks";

function isRightPanelTab(value: unknown): value is RightPanelTab {
  return (
    value === "files" ||
    value === "changes" ||
    value === "graph" ||
    value === "tasks"
  );
}

const rightPanelOpen = defineFlagPref({
  key: RIGHT_PANEL_OPEN_KEY,
  default: false,
});
export const loadRightPanelOpen = rightPanelOpen.load;
export const saveRightPanelOpen = rightPanelOpen.save;

export function loadRightPanelTab(): RightPanelTab {
  const value = readString(RIGHT_PANEL_TAB_KEY);
  return isRightPanelTab(value) ? value : "files";
}

export function saveRightPanelTab(value: RightPanelTab) {
  if (isRightPanelTab(value)) writeString(RIGHT_PANEL_TAB_KEY, value);
}

export function loadRightPanelTabOrder(): RightPanelTab[] {
  // Preserve the Explorer/Changes order from before Graph had its own tab.
  const defaults: RightPanelTab[] = [
    ...loadSidebarTabOrder().filter(
      (tab) => tab === "files" || tab === "changes",
    ),
    "graph",
    "tasks",
  ];
  const parsed = readJson<unknown>(RIGHT_PANEL_TAB_ORDER_KEY, null);
  if (!Array.isArray(parsed)) return defaults;
  const next = [...new Set(parsed.filter(isRightPanelTab))];
  for (const tab of defaults) {
    if (!next.includes(tab)) next.push(tab);
  }
  return next;
}

export function saveRightPanelTabOrder(value: RightPanelTab[]) {
  const order = Array.isArray(value)
    ? [...new Set(value.filter(isRightPanelTab))]
    : [];
  writeJson(RIGHT_PANEL_TAB_ORDER_KEY, order);
}

export function loadRightPanelWidth(): number {
  return Math.round(
    clamp(
      readNumber(RIGHT_PANEL_WIDTH_KEY) ?? RIGHT_PANEL_WIDTH_DEFAULT,
      RIGHT_PANEL_WIDTH_MIN,
      RIGHT_PANEL_WIDTH_MAX,
    ),
  );
}

export function saveRightPanelWidth(value: number) {
  writeNumber(
    RIGHT_PANEL_WIDTH_KEY,
    Math.round(clamp(value, RIGHT_PANEL_WIDTH_MIN, RIGHT_PANEL_WIDTH_MAX)),
  );
}

export function loadSidebarTabOrder(): SidebarTabId[] {
  const parsed = readJson<unknown>(SIDEBAR_TAB_ORDER_KEY, null);
  if (!Array.isArray(parsed)) return [...DEFAULT_SIDEBAR_TAB_ORDER];
  const next = parsed.filter(isSidebarTabId);
  for (const id of DEFAULT_SIDEBAR_TAB_ORDER) {
    if (!next.includes(id)) next.push(id);
  }
  return next.length === DEFAULT_SIDEBAR_TAB_ORDER.length
    ? next
    : [...DEFAULT_SIDEBAR_TAB_ORDER];
}

export function saveSidebarTabOrder(order: SidebarTabId[]) {
  const next = Array.isArray(order)
    ? [...new Set(order.filter(isSidebarTabId))]
    : [];
  writeJson(SIDEBAR_TAB_ORDER_KEY, next);
}

export function loadProjectRailWidth(): number {
  return Math.round(
    clamp(
      readNumber(PROJECT_RAIL_WIDTH_KEY) ?? PROJECT_RAIL_WIDTH_DEFAULT,
      PROJECT_RAIL_WIDTH_MIN,
      PROJECT_RAIL_WIDTH_MAX,
    ),
  );
}

export function saveProjectRailWidth(value: number) {
  writeNumber(
    PROJECT_RAIL_WIDTH_KEY,
    Math.round(clamp(value, PROJECT_RAIL_WIDTH_MIN, PROJECT_RAIL_WIDTH_MAX)),
  );
}

function isTranscriptLayout(value: unknown): value is TranscriptLayout {
  return value === "full" || value === "chat";
}

export function loadTranscriptLayout(): TranscriptLayout {
  const raw = readString(TRANSCRIPT_LAYOUT_KEY);
  return isTranscriptLayout(raw) ? raw : TRANSCRIPT_LAYOUT_DEFAULT;
}

export function saveTranscriptLayout(value: TranscriptLayout) {
  const next = isTranscriptLayout(value) ? value : TRANSCRIPT_LAYOUT_DEFAULT;
  writeString(TRANSCRIPT_LAYOUT_KEY, next);
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<TranscriptLayout>(TRANSCRIPT_LAYOUT_CHANGE_EVENT, {
      detail: next,
    }),
  );
}

/** Layout changes reach this window and any other window on the same profile. */
export function subscribeTranscriptLayout(onStoreChange: () => void) {
  return subscribeToStorageKeys(
    TRANSCRIPT_LAYOUT_KEY,
    TRANSCRIPT_LAYOUT_CHANGE_EVENT,
    onStoreChange,
  );
}

function isChangesView(value: unknown): value is ChangesView {
  return value === "list" || value === "tree";
}

export function loadChangesView(): ChangesView {
  const raw = readString(CHANGES_VIEW_KEY);
  return isChangesView(raw) ? raw : CHANGES_VIEW_DEFAULT;
}

export function saveChangesView(value: ChangesView) {
  writeString(CHANGES_VIEW_KEY, isChangesView(value) ? value : CHANGES_VIEW_DEFAULT);
}

const transcriptAnchor = defineFlagPref({
  key: TRANSCRIPT_ANCHOR_KEY,
  default: TRANSCRIPT_ANCHOR_DEFAULT,
  event: TRANSCRIPT_ANCHOR_CHANGE_EVENT,
});
export const loadTranscriptAnchor = transcriptAnchor.load;
export const saveTranscriptAnchor = transcriptAnchor.save;
export const subscribeTranscriptAnchor = transcriptAnchor.subscribe;

const showExcludedFiles = defineFlagPref({
  key: SHOW_EXCLUDED_FILES_KEY,
  default: SHOW_EXCLUDED_FILES_DEFAULT,
  event: SHOW_EXCLUDED_FILES_CHANGE_EVENT,
});
export const loadShowExcludedFiles = showExcludedFiles.load;
export const saveShowExcludedFiles = showExcludedFiles.save;
export const subscribeShowExcludedFiles = showExcludedFiles.subscribe;
