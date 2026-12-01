/**
 * The interface appearance groups: the theme, the glass translucency and the
 * workspace layout. The chat background has its own module.
 */
import {
  useCallback,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";
import {
  INSET_LAYOUT_DEFAULT,
  applyAccentColor,
  applyBodyGlass,
  applyDiffPalette,
  applyInterfaceBlur,
  applyKdeBlur,
  applySidebarOpacity,
  applyThemeDarkLightness,
  applyThemePreference,
  applyThemeTint,
  applyWorkspaceTheme,
  isKdeBlurActive,
  isKdeBlurSupported,
  isLightScheme,
  loadAccentColor,
  loadBodyGlass,
  loadDiffPalette,
  loadInsetGlass,
  loadInsetLayout,
  loadInterfaceBlur,
  loadShowExcludedFiles,
  loadSidebarOpacity,
  loadThemeDarkLightness,
  loadThemeHue,
  loadThemePreference,
  loadThemeSaturation,
  loadWorkspaceTheme,
  saveAccentColor,
  saveBodyGlass,
  saveDiffPalette,
  saveInsetGlass,
  saveInsetLayout,
  saveInterfaceBlur,
  saveShowExcludedFiles,
  saveSidebarOpacity,
  saveThemeDarkLightness,
  saveThemeHue,
  saveThemePreference,
  saveThemeSaturation,
  saveWorkspaceTheme,
  subscribeInsetLayout,
  subscribeKdeBlur,
  syncNativeGlass,
  type DiffPalette,
  type ThemePreference,
} from "../model/appearance";
import {
  loadCollapsedProjectRailMode,
  loadFileTabMode,
  loadTabAnimationsEnabled,
  saveCollapsedProjectRailMode,
  saveFileTabMode,
  saveTabAnimationsEnabled,
  type CollapsedProjectRailMode,
  type FileTabMode,
} from "../model/settings";
import {
  applyUiScale,
  loadUiScale,
  saveUiScale,
  subscribeUiScale,
} from "../model/uiScale";
import type { WorkspaceThemeId } from "../model/workspaceThemes";

/** The colour, the tint and the palette the diff uses. */
export function useThemeSettings() {
  const [themePreference, setThemePreference] =
    useState<ThemePreference>(loadThemePreference);
  const [accentColor, setAccentColor] = useState(loadAccentColor);
  const [workspaceTheme, setWorkspaceTheme] =
    useState<WorkspaceThemeId>(loadWorkspaceTheme);
  const [themeHue, setThemeHue] = useState(loadThemeHue);
  const [themeSaturation, setThemeSaturation] = useState(loadThemeSaturation);
  const [themeDarkLightness, setThemeDarkLightness] = useState(
    loadThemeDarkLightness,
  );
  const [diffPalette, setDiffPalette] = useState<DiffPalette>(loadDiffPalette);

  const onPreference = useCallback((next: ThemePreference) => {
    applyThemePreference(next);
    saveThemePreference(next);
    setThemePreference(next);
  }, []);

  const onAccentColor = useCallback((value: string | null) => {
    const next = applyAccentColor(value);
    saveAccentColor(next);
    setAccentColor(next);
  }, []);

  const onWorkspaceTheme = useCallback((value: WorkspaceThemeId) => {
    const next = applyWorkspaceTheme(value);
    saveWorkspaceTheme(next);
    setWorkspaceTheme(next);
  }, []);

  const onTint = useCallback(
    (patch: { hue?: number; saturation?: number }) => {
      // The untouched half is read fresh: another window may have changed it
      // since this render, and saving a stale value would overwrite it.
      const next = applyThemeTint(
        patch.hue ?? loadThemeHue(),
        patch.saturation ?? loadThemeSaturation(),
      );
      saveThemeHue(next.hue);
      saveThemeSaturation(next.saturation);
      setThemeHue(next.hue);
      setThemeSaturation(next.saturation);
    },
    [],
  );

  const onDarkLightness = useCallback((value: number) => {
    const next = applyThemeDarkLightness(value);
    saveThemeDarkLightness(next);
    setThemeDarkLightness(next);
  }, []);

  const onDiffPalette = useCallback((next: DiffPalette) => {
    applyDiffPalette(next);
    saveDiffPalette(next);
    setDiffPalette(next);
  }, []);

  return {
    preference: themePreference,
    accentColor,
    workspaceTheme,
    hue: themeHue,
    saturation: themeSaturation,
    darkLightness: themeDarkLightness,
    diffPalette,
    onPreference,
    onAccentColor,
    onWorkspaceTheme,
    onTint,
    onDarkLightness,
    onDiffPalette,
  };
}

/** The translucency: how much the window shows through, and the blur. */
export function useGlassSettings() {
  const [opacity, setOpacity] = useState(loadSidebarOpacity);
  const [interfaceBlur, setInterfaceBlur] = useState(loadInterfaceBlur);
  const [bodyGlass, setBodyGlass] = useState(loadBodyGlass);
  const [insetGlass, setInsetGlass] = useState(loadInsetGlass);
  const insetLayout = useSyncExternalStore(
    subscribeInsetLayout,
    loadInsetLayout,
    () => INSET_LAYOUT_DEFAULT,
  );
  const kdeBlurActive = useSyncExternalStore(
    subscribeKdeBlur,
    isKdeBlurActive,
    () => false,
  );
  const kdeBlurSupported = useSyncExternalStore(
    subscribeKdeBlur,
    isKdeBlurSupported,
    () => false,
  );

  const onOpacity = useCallback((percent: number) => {
    const next = applySidebarOpacity(percent / 100);
    saveSidebarOpacity(next);
    setOpacity(next);
  }, []);

  const onInterfaceBlur = useCallback((radius: number) => {
    const next = applyInterfaceBlur(radius);
    saveInterfaceBlur(next);
    setInterfaceBlur(next);
  }, []);

  const onBodyGlass = useCallback((next: boolean) => {
    applyBodyGlass(next);
    saveBodyGlass(next);
    setBodyGlass(next);
    syncNativeGlass(isLightScheme() ? "light" : "dark");
  }, []);

  const onInsetLayout = useCallback((next: boolean) => {
    saveInsetLayout(next);
  }, []);

  const onInsetGlass = useCallback((next: boolean) => {
    saveInsetGlass(next);
    setInsetGlass(next);
    applyKdeBlur(next);
    syncNativeGlass(isLightScheme() ? "light" : "dark");
  }, []);

  return {
    opacity,
    interfaceBlur,
    bodyGlass,
    insetGlass,
    insetLayout,
    kdeBlurActive,
    kdeBlurSupported,
    onOpacity,
    onInterfaceBlur,
    onBodyGlass,
    onInsetGlass,
    onInsetLayout,
  };
}

/** The workspace layout: which files show, how big the interface is, the rail. */
export function useLayoutSettings(
  controlledCollapsedProjectRailMode?: CollapsedProjectRailMode,
  onControlledCollapsedProjectRailModeChange?: (
    mode: CollapsedProjectRailMode,
  ) => void,
) {
  const [showExcludedFiles, setShowExcludedFiles] = useState(
    loadShowExcludedFiles,
  );
  const [uiScale, setUiScale] = useState(loadUiScale);
  const [fileTabMode, setFileTabMode] = useState<FileTabMode>(loadFileTabMode);
  const [tabAnimationsEnabled, setTabAnimationsEnabled] = useState(
    loadTabAnimationsEnabled,
  );
  const [storedCollapsedProjectRailMode, setStoredCollapsedProjectRailMode] =
    useState<CollapsedProjectRailMode>(loadCollapsedProjectRailMode);
  const collapsedProjectRailMode =
    controlledCollapsedProjectRailMode ?? storedCollapsedProjectRailMode;

  useEffect(() => subscribeUiScale(() => setUiScale(loadUiScale())), []);

  const onShowExcludedFiles = useCallback((next: boolean) => {
    saveShowExcludedFiles(next);
    setShowExcludedFiles(next);
  }, []);

  const onUiScale = useCallback((percent: number) => {
    const next = saveUiScale(percent / 100);
    setUiScale(next);
    void applyUiScale(next);
  }, []);

  const onFileTabMode = useCallback((next: FileTabMode) => {
    saveFileTabMode(next);
    setFileTabMode(next);
  }, []);

  const onTabAnimationsEnabled = useCallback((next: boolean) => {
    saveTabAnimationsEnabled(next);
    setTabAnimationsEnabled(next);
  }, []);

  const onCollapsedProjectRailMode = useCallback(
    (next: CollapsedProjectRailMode) => {
      saveCollapsedProjectRailMode(next);
      setStoredCollapsedProjectRailMode(next);
      onControlledCollapsedProjectRailModeChange?.(next);
    },
    [onControlledCollapsedProjectRailModeChange],
  );

  return {
    showExcludedFiles,
    uiScale,
    fileTabMode,
    tabAnimationsEnabled,
    collapsedProjectRailMode,
    onShowExcludedFiles,
    onUiScale,
    onFileTabMode,
    onTabAnimationsEnabled,
    onCollapsedProjectRailMode,
  };
}
