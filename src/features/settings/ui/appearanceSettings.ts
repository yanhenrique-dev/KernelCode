import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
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
  applyAccentColor,
  applyBodyGlass,
  applyKdeBlur,
  applyChatBackground,
  applyChatBackgroundAdjust,
  applyChatBackgroundEmptyOpacity,
  applyChatBackgroundScope,
  applyChatBackgroundSessionOpacity,
  applyChatBackgroundFade,
  applyDiffPalette,
  applyInterfaceBlur,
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
  loadChatBackgroundAdjust,
  loadChatBackgroundEffectParams,
  loadChatBackgroundEmptyOpacity,
  loadChatBackgroundFixedOnSplit,
  loadChatBackgroundLayout,
  loadChatBackgroundMotion,
  loadChatBackgroundSource,
  loadChatBackgroundScope,
  loadChatBackgroundSessionOpacity,
  loadChatBackgroundFade,
  loadDiffPalette,
  loadInsetGlass,
  loadInsetLayout,
  loadInterfaceBlur,
  loadNewThreadBackgroundEffect,
  loadShowExcludedFiles,
  loadSidebarOpacity,
  loadThemeDarkLightness,
  loadThemeHue,
  loadThemePreference,
  loadThemeSaturation,
  loadWorkspaceTheme,
  saveAccentColor,
  saveBodyGlass,
  saveChatBackgroundAdjust,
  saveChatBackgroundEffectParams,
  saveChatBackgroundEmptyOpacity,
  saveChatBackgroundFixedOnSplit,
  saveChatBackgroundFit,
  saveChatBackgroundFocal,
  saveChatBackgroundMirror,
  saveChatBackgroundSource,
  saveChatBackgroundScope,
  saveChatBackgroundSessionOpacity,
  saveChatBackgroundFade,
  saveChatBackgroundZoom,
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
  setNewThreadBackgroundEffect,
  subscribeInsetLayout,
  subscribeKdeBlur,
  syncNativeGlass,
  type ChatBackgroundScope,
  type DiffPalette,
  type NewThreadBackgroundEffect,
  type ThemePreference,
} from "../model/appearance";
import type {
  BackgroundAdjust,
  BackgroundFit,
  BackgroundSource,
} from "../model/chatBackground/config";
import { withEffectParam } from "../model/chatBackground/effectParams";
import type { BackgroundLayout } from "../model/chatBackground/layout";
import {
  WORKSPACE_THEME_DEFAULT,
  type WorkspaceThemeId,
} from "../model/workspaceThemes";
import {
  COLLAPSED_PROJECT_RAIL_MODE_DEFAULT,
  FILE_TAB_MODE_DEFAULT,
  TAB_ANIMATIONS_ENABLED_DEFAULT,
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
  UI_SCALE_DEFAULT,
} from "../model/uiScale";
import {
  collectOrphanChatBackgrounds,
  pickAndSaveChatBackground,
  removeChatBackground,
} from "../../projects/model/chatBackground";
import { errorMessage } from "./formatError";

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

/** The image behind the conversation and how much of it shows. */
export function useBackgroundSettings() {
  const [source, setSource] = useState<BackgroundSource>(
    loadChatBackgroundSource,
  );
  const path = source.kind === "image" ? source.path : null;
  const [emptyOpacity, setEmptyOpacity] = useState(
    loadChatBackgroundEmptyOpacity,
  );
  const [sessionOpacity, setSessionOpacity] = useState(
    loadChatBackgroundSessionOpacity,
  );
  const [fade, setFade] = useState(loadChatBackgroundFade);
  const [scope, setScope] = useState<ChatBackgroundScope>(loadChatBackgroundScope);
  const [fixedOnSplit, setFixedOnSplit] = useState(
    loadChatBackgroundFixedOnSplit,
  );
  const [effect, setEffect] = useState<NewThreadBackgroundEffect>(
    loadNewThreadBackgroundEffect,
  );
  const [layout, setLayout] = useState<BackgroundLayout>(
    loadChatBackgroundLayout,
  );
  const [adjust, setAdjust] = useState<BackgroundAdjust>(
    loadChatBackgroundAdjust,
  );
  const [effectParams, setEffectParams] = useState(
    loadChatBackgroundEffectParams,
  );
  const effectParamsRef = useRef(effectParams);
  const effectParamAdjustingRef = useRef(false);
  const [motion, setMotion] = useState(loadChatBackgroundMotion);
  const adjustRef = useRef(adjust);
  const adjustingRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const applySource = useCallback((next: BackgroundSource) => {
    saveChatBackgroundSource(next);
    applyChatBackground(next);
    setSource(next);
  }, []);

  const onChoose = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const chosen = await pickAndSaveChatBackground();
      if (!chosen) return;
      applySource({ kind: "image", path: chosen });
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }, [applySource]);

  const onClear = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      await removeChatBackground();
      applySource({ kind: "none" });
      void collectOrphanChatBackgrounds().catch(() => undefined);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }, [applySource]);

  const onSource = useCallback(
    (next: BackgroundSource) => {
      if (next.kind !== "image") {
        setNewThreadBackgroundEffect("none");
        setEffect("none");
      }
      applySource(next);
    },
    [applySource],
  );

  const onEmptyOpacity = useCallback((percent: number) => {
    const next = applyChatBackgroundEmptyOpacity(percent / 100);
    saveChatBackgroundEmptyOpacity(next);
    setEmptyOpacity(next);
  }, []);

  const onSessionOpacity = useCallback((percent: number) => {
    const next = applyChatBackgroundSessionOpacity(percent / 100);
    saveChatBackgroundSessionOpacity(next);
    setSessionOpacity(next);
  }, []);

  const onFade = useCallback((percent: number) => {
    const next = applyChatBackgroundFade(percent / 100);
    saveChatBackgroundFade(next);
    setFade(next);
  }, []);

  const onScope = useCallback((next: ChatBackgroundScope) => {
    applyChatBackgroundScope(next);
    saveChatBackgroundScope(next);
    setScope(next);
  }, []);

  const onFixedOnSplit = useCallback((next: boolean) => {
    saveChatBackgroundFixedOnSplit(next);
    setFixedOnSplit(next);
  }, []);

  const onEffect = useCallback((next: NewThreadBackgroundEffect) => {
    setNewThreadBackgroundEffect(next);
    setEffect(next);
  }, []);

  // Each effect param change re-renders the background in the worker. Coalesce
  // per frame so a slider drag cannot queue a render for every pointer event.
  const effectParamFrame = useRef<number | undefined>(undefined);
  const onEffectParam = useCallback(
    (key: string, value: number) => {
      const next = withEffectParam(
        effectParamsRef.current,
        effect,
        key,
        value,
      );
      effectParamsRef.current = next;
      setEffectParams(next);
      if (effectParamFrame.current !== undefined) return;
      effectParamFrame.current = requestAnimationFrame(() => {
        effectParamFrame.current = undefined;
        saveChatBackgroundEffectParams(
          effectParamsRef.current,
          effectParamAdjustingRef.current ? 512 : undefined,
        );
      });
    },
    [effect],
  );
  const onEffectParamStart = useCallback(() => {
    effectParamAdjustingRef.current = true;
  }, []);
  const onEffectParamEnd = useCallback(() => {
    effectParamAdjustingRef.current = false;
    saveChatBackgroundEffectParams(effectParamsRef.current);
  }, []);
  useEffect(
    () => () => {
      if (effectParamFrame.current === undefined) return;
      cancelAnimationFrame(effectParamFrame.current);
      effectParamFrame.current = undefined;
      saveChatBackgroundEffectParams(effectParamsRef.current);
    },
    [],
  );

  const onResetEffectParams = useCallback(() => {
    effectParamsRef.current = {};
    saveChatBackgroundEffectParams({});
    setEffectParams({});
  }, []);

  const syncLayout = useCallback(() => {
    setLayout(loadChatBackgroundLayout());
  }, []);

  /** Re-reads every background setting after a profile replaced the stored
   * configuration, so the controls show what is actually applied. */
  const reload = useCallback(() => {
    const nextAdjust = loadChatBackgroundAdjust();
    const nextEffectParams = loadChatBackgroundEffectParams();
    adjustRef.current = nextAdjust;
    effectParamsRef.current = nextEffectParams;
    setSource(loadChatBackgroundSource());
    setEmptyOpacity(loadChatBackgroundEmptyOpacity());
    setSessionOpacity(loadChatBackgroundSessionOpacity());
    setFade(loadChatBackgroundFade());
    setScope(loadChatBackgroundScope());
    setFixedOnSplit(loadChatBackgroundFixedOnSplit());
    setEffect(loadNewThreadBackgroundEffect());
    setLayout(loadChatBackgroundLayout());
    setAdjust(nextAdjust);
    setEffectParams(nextEffectParams);
    setMotion(loadChatBackgroundMotion());
  }, []);

  const onFit = useCallback(
    (next: BackgroundFit) => {
      saveChatBackgroundFit(next);
      syncLayout();
    },
    [syncLayout],
  );

  const onZoom = useCallback(
    (percent: number) => {
      saveChatBackgroundZoom(percent / 100);
      syncLayout();
    },
    [syncLayout],
  );

  const onFocal = useCallback(
    (next: { x: number; y: number }) => {
      saveChatBackgroundFocal(next);
      syncLayout();
    },
    [syncLayout],
  );

  const onMirror = useCallback(
    (next: boolean) => {
      saveChatBackgroundMirror(next);
      syncLayout();
    },
    [syncLayout],
  );

  const onAdjust = useCallback((patch: BackgroundAdjust) => {
    const next: BackgroundAdjust = { ...adjustRef.current, ...patch };
    adjustRef.current = next;
    saveChatBackgroundAdjust(next);
    applyChatBackgroundAdjust(next, adjustingRef.current ? 512 : undefined);
    setAdjust(next);
  }, []);

  const onAdjustStart = useCallback(() => {
    adjustingRef.current = true;
  }, []);

  const onAdjustEnd = useCallback(() => {
    adjustingRef.current = false;
    applyChatBackgroundAdjust(adjustRef.current);
  }, []);

  return {
    source,
    path,
    emptyOpacity,
    sessionOpacity,
    fade,
    scope,
    fixedOnSplit,
    effect,
    effectParams,
    motion,
    layout,
    adjust,
    busy,
    error,
    onChoose,
    onClear,
    onSource,
    onEmptyOpacity,
    onSessionOpacity,
    onFade,
    onScope,
    onFixedOnSplit,
    onEffect,
    onEffectParam,
    onEffectParamStart,
    onEffectParamEnd,
    onEffectReset: onResetEffectParams,
    onFit,
    onZoom,
    onFocal,
    onMirror,
    onAdjust,
    onAdjustStart,
    onAdjustEnd,
    reload,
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
