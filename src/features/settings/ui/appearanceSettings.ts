import { useCallback } from "react";
import {
  ACCENT_COLOR_DEFAULT,
  BODY_GLASS_DEFAULT,
  CHAT_BACKGROUND_EMPTY_OPACITY_DEFAULT,
  CHAT_BACKGROUND_FADE_DEFAULT,
  CHAT_BACKGROUND_FIXED_ON_SPLIT_DEFAULT,
  CHAT_BACKGROUND_SCOPE_DEFAULT,
  CHAT_BACKGROUND_SESSION_OPACITY_DEFAULT,
  DIFF_PALETTE_DEFAULT,
  INSET_GLASS_DEFAULT,
  INSET_LAYOUT_DEFAULT,
  INTERFACE_BLUR_DEFAULT,
  NEW_THREAD_BACKGROUND_EFFECT_DEFAULT,
  SHOW_EXCLUDED_FILES_DEFAULT,
  SIDEBAR_OPACITY_DEFAULT,
  THEME_DARK_LIGHTNESS_DEFAULT,
  THEME_HUE_DEFAULT,
  THEME_PREFERENCE_DEFAULT,
  THEME_SATURATION_DEFAULT,
} from "../model/appearance";
import {
  COLLAPSED_PROJECT_RAIL_MODE_DEFAULT,
  FILE_TAB_MODE_DEFAULT,
  TAB_ANIMATIONS_ENABLED_DEFAULT,
  type CollapsedProjectRailMode,
} from "../model/settings";
import { UI_SCALE_DEFAULT } from "../model/uiScale";
import { WORKSPACE_THEME_DEFAULT } from "../model/workspaceThemes";
import { useBackgroundSettings } from "./appearanceSettingsBackground";
import {
  useGlassSettings,
  useLayoutSettings,
  useThemeSettings,
} from "./appearanceSettingsInterface";

export {
  useThemeSettings,
  useGlassSettings,
  useBackgroundSettings,
  useLayoutSettings,
};

/**
 * The appearance settings, one group per concern. Every row in the page reads
 * from the group it belongs to.
 */
export function useAppearanceSettings(
  controlledCollapsedProjectRailMode?: CollapsedProjectRailMode,
  onControlledCollapsedProjectRailModeChange?: (
    mode: CollapsedProjectRailMode,
  ) => void,
) {
  const theme = useThemeSettings();
  const glass = useGlassSettings();
  const background = useBackgroundSettings();
  const layout = useLayoutSettings(
    controlledCollapsedProjectRailMode,
    onControlledCollapsedProjectRailModeChange,
  );

  const restoreDefaults = useCallback(() => {
    theme.onPreference(THEME_PREFERENCE_DEFAULT);
    theme.onAccentColor(ACCENT_COLOR_DEFAULT);
    theme.onWorkspaceTheme(WORKSPACE_THEME_DEFAULT);
    glass.onOpacity(Math.round(SIDEBAR_OPACITY_DEFAULT * 100));
    glass.onInterfaceBlur(INTERFACE_BLUR_DEFAULT);
    theme.onTint({ hue: THEME_HUE_DEFAULT, saturation: THEME_SATURATION_DEFAULT });
    theme.onDarkLightness(THEME_DARK_LIGHTNESS_DEFAULT);
    glass.onBodyGlass(BODY_GLASS_DEFAULT);
    glass.onInsetLayout(INSET_LAYOUT_DEFAULT);
    glass.onInsetGlass(INSET_GLASS_DEFAULT);
    layout.onShowExcludedFiles(SHOW_EXCLUDED_FILES_DEFAULT);
    background.onEmptyOpacity(
      Math.round(CHAT_BACKGROUND_EMPTY_OPACITY_DEFAULT * 100),
    );
    background.onSessionOpacity(
      Math.round(CHAT_BACKGROUND_SESSION_OPACITY_DEFAULT * 100),
    );
    background.onFade(Math.round(CHAT_BACKGROUND_FADE_DEFAULT * 100));
    background.onScope(CHAT_BACKGROUND_SCOPE_DEFAULT);
    background.onFixedOnSplit(CHAT_BACKGROUND_FIXED_ON_SPLIT_DEFAULT);
    // Restore the presentation, not the picture: the chosen image is the
    // user's, and clearing it here made a misclick permanent.
    background.onFit("cover");
    background.onZoom(100);
    background.onFocal({ x: 0.5, y: 0.5 });
    background.onMirror(false);
    background.onAdjust({
      blur: 0,
      brightness: 1,
      contrast: 1,
      saturation: 1,
      tint: undefined,
      vignette: 0,
      grain: 0,
    });
    background.onEffectReset();
    theme.onDiffPalette(DIFF_PALETTE_DEFAULT);
    background.onEffect(NEW_THREAD_BACKGROUND_EFFECT_DEFAULT);
    layout.onUiScale(Math.round(UI_SCALE_DEFAULT * 100));
    layout.onFileTabMode(FILE_TAB_MODE_DEFAULT);
    layout.onTabAnimationsEnabled(TAB_ANIMATIONS_ENABLED_DEFAULT);
    layout.onCollapsedProjectRailMode(COLLAPSED_PROJECT_RAIL_MODE_DEFAULT);
  }, [theme, glass, background, layout]);

  return { theme, glass, background, layout, restoreDefaults };
}

export type AppearanceSettings = ReturnType<typeof useAppearanceSettings>;
