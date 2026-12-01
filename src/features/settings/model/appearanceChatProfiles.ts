import {
  CHAT_BACKGROUND_FIXED_ON_SPLIT_DEFAULT,
  type BackgroundEffectMotion,
  type ChatBackgroundConfig,
} from "./chatBackground/config";
import {
  loadGlobalChatBackground,
  replaceGlobalChatBackground,
  saveGlobalChatBackground,
} from "./chatBackground/legacy";
import {
  loadProfileStore,
  scheduledProfileId,
} from "./chatBackground/profiles";
import {
  SCHEME_CHANGE_EVENT,
  loadThemePreference,
  resolveColorScheme,
} from "./appearancePreferences";
import {
  applyChatBackground,
  applyChatBackgroundAdjust,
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
  loadChatBackgroundSource,
  notifyChatBackgroundPathChange,
} from "./appearanceChatBackground";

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
  notifyChatBackgroundPathChange();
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
