import { clamp } from "./themeTint";
import {
  CHAT_BACKGROUND_EMPTY_OPACITY_DEFAULT,
  CHAT_BACKGROUND_FADE_DEFAULT,
  CHAT_BACKGROUND_OPACITY_MAX,
  CHAT_BACKGROUND_OPACITY_MIN,
  CHAT_BACKGROUND_SCOPE_DEFAULT,
  CHAT_BACKGROUND_SESSION_OPACITY_DEFAULT,
  type BackgroundAdjust,
  type BackgroundFit,
} from "./chatBackground/config";
import {
  loadGlobalChatBackground,
  saveGlobalChatBackground,
} from "./chatBackground/legacy";
import {
  BACKGROUND_LAYOUT_DEFAULT,
  chatBackgroundLayoutStyle,
  type BackgroundLayout,
} from "./chatBackground/layout";
import { toBackgroundAdjust } from "./chatBackground/adjust";
import { notifyChatBackgroundLayout } from "./appearanceChatBackground";

export type ChatBackgroundScope = "empty" | "all";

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
    scope:
      value === "empty" || value === "all"
        ? value
        : CHAT_BACKGROUND_SCOPE_DEFAULT,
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
