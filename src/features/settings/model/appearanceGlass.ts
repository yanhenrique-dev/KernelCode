import { hslToRgb, type Rgb } from "../../../shared/lib/colorUtils";
import { defineFlagPref } from "./prefFactory";
import { setWindowBackgroundBlur, setWindowGlass } from "./appearanceBridge";
import {
  THEME_DARK_LIGHTNESS_DEFAULT,
  THEME_HUE_DEFAULT,
  THEME_SATURATION_DEFAULT,
  applyThemeDarkLightness,
  applyThemeTint,
  loadThemeDarkLightness,
  loadThemeHue,
  loadThemeSaturation,
} from "./themeTint";
import { workspaceTheme } from "./workspaceThemes";
import {
  appliedWorkspaceThemeId,
  isLightScheme,
  type ColorScheme,
} from "./appearancePreferences";

export const BODY_KEY = "kernelcode.bodyGlass";
export const INSET_LAYOUT_KEY = "kernelcode.insetLayout";
export const INSET_GLASS_KEY = "kernelcode.insetGlass";

export const BODY_GLASS_DEFAULT = false;

export const INSET_LAYOUT_DEFAULT = false;
export const INSET_GLASS_DEFAULT = true;

/** Fired on `window` when the inset layout setting flips. */
const INSET_LAYOUT_CHANGE_EVENT = "kernelcode:inset-layout-change";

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

function insetLayoutActive(): boolean {
  return document.documentElement.classList.contains("layout-inset");
}

/** The glass switch of the layout currently on screen. */
export function currentGlassEnabled(): boolean {
  return insetLayoutActive() || loadInsetLayout()
    ? loadInsetGlass()
    : loadBodyGlass();
}

/** Whether the opaque launch cover is gone and the window can be tinted. */
export function isNativeGlassReady(): boolean {
  return nativeGlassReady;
}

/** The page colour, also used by the native glass tint. */
function opaqueWindowBackground(): Rgb {
  if (insetLayoutActive()) {
    const theme = workspaceTheme(appliedWorkspaceThemeId());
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

function hexToRgb(hex: string): Rgb {
  const value = Number.parseInt(hex.slice(1), 16);
  return { r: (value >> 16) & 255, g: (value >> 8) & 255, b: value & 255 };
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
