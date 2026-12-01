import {
  ACCENT_COLOR_KEY,
  THEME_DARK_LIGHTNESS_KEY,
  THEME_HUE_KEY,
  THEME_SATURATION_KEY,
  applyAccentColor,
  applyThemeDarkLightness,
  applyThemeTint,
  loadAccentColor,
  loadThemeDarkLightness,
  loadThemeHue,
  loadThemeSaturation,
} from "./themeTint";
import {
  SCHEME_CHANGE_EVENT,
  SCHEME_KEY,
  WORKSPACE_THEME_KEY,
  applyDiffPalette,
  applyWorkspaceTheme,
  loadDiffPalette,
  loadThemePreference,
  loadWorkspaceTheme,
  resolveColorScheme,
  systemQuery,
  type ColorScheme,
  type ThemePreference,
} from "./appearancePreferences";
import {
  BODY_KEY,
  INSET_GLASS_KEY,
  INSET_LAYOUT_KEY,
  applyBodyGlass,
  applyInsetLayout,
  currentGlassEnabled,
  isNativeGlassReady,
  loadBodyGlass,
  loadInsetLayout,
  syncNativeGlass,
} from "./appearanceGlass";
import {
  INTERFACE_BLUR_KEY,
  OPACITY_KEY,
  applyInterfaceBlur,
  applySidebarOpacity,
  loadInterfaceBlur,
  loadSidebarOpacity,
} from "./appearanceChrome";
import {
  loadChatBackgroundPath,
  loadChatBackgroundSource,
} from "./appearanceChatBackground";
import {
  applyChatBackground,
  applyChatBackgroundAdjust,
  renderChatBackground,
} from "./appearanceChatRender";
import {
  applyChatBackgroundEmptyOpacity,
  applyChatBackgroundFade,
  applyChatBackgroundLayout,
  applyChatBackgroundScope,
  applyChatBackgroundSessionOpacity,
  loadChatBackgroundAdjust,
  loadChatBackgroundEmptyOpacity,
  loadChatBackgroundFade,
  loadChatBackgroundLayout,
  loadChatBackgroundScope,
  loadChatBackgroundSessionOpacity,
} from "./appearanceChatLayout";
import {
  applyChatBackgroundFixedOnSplit,
  applyChatBackgroundMotion,
  initChatBackgroundProfileSchedule,
  loadChatBackgroundFixedOnSplit,
  loadChatBackgroundMotion,
} from "./appearanceChatProfiles";
import { CHAT_BACKGROUND_CONFIG_KEY } from "./chatBackground/config";
import { PROFILES_KEY } from "./chatBackground/profiles";
import { applyUiScale, loadUiScale } from "./uiScale";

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

export {
  DIFF_PALETTE_DEFAULT,
  SCHEME_CHANGE_EVENT,
  THEME_PREFERENCE_DEFAULT,
  applyDiffPalette,
  applyWorkspaceTheme,
  isLightScheme,
  loadDiffPalette,
  loadThemePreference,
  loadWorkspaceTheme,
  resolveColorScheme,
  saveDiffPalette,
  saveThemePreference,
  saveWorkspaceTheme,
} from "./appearancePreferences";
export type {
  ColorScheme,
  DiffPalette,
  ThemePreference,
} from "./appearancePreferences";

export {
  BODY_GLASS_DEFAULT,
  INSET_GLASS_DEFAULT,
  INSET_LAYOUT_DEFAULT,
  activateWindowAppearance,
  applyBodyGlass,
  applyInsetLayout,
  applyKdeBlur,
  isKdeBlurActive,
  isKdeBlurSupported,
  loadBodyGlass,
  loadInsetGlass,
  loadInsetLayout,
  saveBodyGlass,
  saveInsetGlass,
  saveInsetLayout,
  subscribeInsetLayout,
  subscribeKdeBlur,
  syncNativeGlass,
} from "./appearanceGlass";

export {
  INTERFACE_BLUR_DEFAULT,
  INTERFACE_BLUR_MAX,
  INTERFACE_BLUR_MIN,
  PROJECT_RAIL_WIDTH_DEFAULT,
  PROJECT_RAIL_WIDTH_MAX,
  PROJECT_RAIL_WIDTH_MIN,
  RIGHT_PANEL_WIDTH_DEFAULT,
  RIGHT_PANEL_WIDTH_MAX,
  RIGHT_PANEL_WIDTH_MIN,
  SIDEBAR_OPACITY_DEFAULT,
  SIDEBAR_OPACITY_MAX,
  SIDEBAR_OPACITY_MIN,
  applyInterfaceBlur,
  applySidebarOpacity,
  loadInterfaceBlur,
  loadProjectRailOpen,
  loadProjectRailWidth,
  loadRightPanelOpen,
  loadRightPanelTab,
  loadRightPanelTabOrder,
  loadRightPanelWidth,
  loadSessionSidebarOpen,
  loadSidebarOpacity,
  loadSidebarTabOrder,
  saveInterfaceBlur,
  saveProjectRailOpen,
  saveProjectRailWidth,
  saveRightPanelOpen,
  saveRightPanelTab,
  saveRightPanelTabOrder,
  saveRightPanelWidth,
  saveSessionSidebarOpen,
  saveSidebarOpacity,
  saveSidebarTabOrder,
} from "./appearanceChrome";
export type { RightPanelTab, SidebarTabId } from "./appearanceChrome";

export {
  SHOW_EXCLUDED_FILES_DEFAULT,
  TRANSCRIPT_ANCHOR_CHANGE_EVENT,
  TRANSCRIPT_ANCHOR_DEFAULT,
  TRANSCRIPT_LAYOUT_CHANGE_EVENT,
  TRANSCRIPT_LAYOUT_DEFAULT,
  loadChangesView,
  loadShowExcludedFiles,
  loadTranscriptAnchor,
  loadTranscriptLayout,
  saveChangesView,
  saveShowExcludedFiles,
  saveTranscriptAnchor,
  saveTranscriptLayout,
  subscribeShowExcludedFiles,
  subscribeTranscriptAnchor,
  subscribeTranscriptLayout,
} from "./appearancePreferences";
export type { ChangesView, TranscriptLayout } from "./appearancePreferences";

export {
  NEW_THREAD_BACKGROUND_EFFECTS,
  NEW_THREAD_BACKGROUND_EFFECT_DEFAULT,
  NEW_THREAD_BACKGROUND_EFFECT_DESCRIPTION,
  NEW_THREAD_BACKGROUND_EFFECT_LABEL,
  chatBackgroundImageRevision,
  chatBackgroundLayoutRevisionValue,
  chatBackgroundSrc,
  loadChatBackgroundEffectParams,
  loadChatBackgroundPath,
  loadChatBackgroundSource,
  loadNewThreadBackgroundEffect,
  newThreadBackgroundEffectDescription,
  newThreadBackgroundEffectLabel,
  saveChatBackgroundSource,
  saveNewThreadBackgroundEffect,
  subscribeChatBackgroundLayout,
  subscribeChatBackgroundPath,
} from "./appearanceChatBackground";

export {
  applyAdjustCss,
  applyChatBackground,
  applyChatBackgroundAdjust,
  applyNewThreadBackgroundEffect,
  requestEffectRender,
  saveChatBackgroundEffectParams,
  setNewThreadBackgroundEffect,
} from "./appearanceChatRender";

export * from "./appearanceChatLayout";

export * from "./appearanceChatProfiles";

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

/** Keeps the "system" preference in sync when the OS flips appearance. */
export function watchSystemColorScheme() {
  const query = systemQuery();
  if (!query) return;
  query.addEventListener("change", () => {
    const preference = loadThemePreference();
    if (preference === "system") applyThemePreference(preference);
  });
}

export function applyThemePreference(value: ThemePreference): ColorScheme {
  const next = resolveColorScheme(value);
  const root = document.documentElement;
  const changed = root.classList.contains("theme-light") !== (next === "light");
  root.classList.toggle("theme-light", next === "light");
  // Cross-window theme storage events land here for every theme key, accent
  // and tint included. Repainting the background on all of them flickers it.
  if (!changed) return next;
  if (isNativeGlassReady()) syncNativeGlass(next);
  window.dispatchEvent(
    new CustomEvent<ColorScheme>(SCHEME_CHANGE_EVENT, { detail: next }),
  );
  const backgroundPath = loadChatBackgroundPath();
  if (backgroundPath && root.classList.contains("has-chat-background")) {
    renderChatBackground({ path: backgroundPath });
  }
  return next;
}
