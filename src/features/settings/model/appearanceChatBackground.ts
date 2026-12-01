import type { LocaleKey, Translate } from "../../../shared/lib/locale";
import { enTranslate } from "./translate";
import type { NewThreadBackgroundEffect } from "./backgroundEffectType";
import { chatBackgroundAssetUrl } from "./appearanceBridge";
import {
  loadGlobalChatBackground,
  saveGlobalChatBackground,
} from "./chatBackground/legacy";
import type { BackgroundSource } from "./chatBackground/config";

let chatBackgroundRevision = Date.now();

/** Changes when the global background image is rewritten on disk. */
export function chatBackgroundImageRevision(): number {
  return chatBackgroundRevision;
}

/** Internal: the renderer bumps the revision when it repaints an image. */
export function bumpChatBackgroundRevision(): number {
  chatBackgroundRevision += 1;
  return chatBackgroundRevision;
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

export function notifyChatBackgroundLayout() {
  chatBackgroundLayoutRevision += 1;
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(CHAT_BACKGROUND_LAYOUT_CHANGE_EVENT));
  }
}

export function notifyChatBackgroundPathChange() {
  window.dispatchEvent(new Event(CHAT_BACKGROUND_PATH_CHANGE_EVENT));
}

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

export function loadChatBackgroundSource(): BackgroundSource {
  return loadGlobalChatBackground().config.source ?? { kind: "none" };
}

export function saveChatBackgroundSource(source: BackgroundSource) {
  saveGlobalChatBackground({ v: 1, source });
  if (typeof window === "undefined") return;
  notifyChatBackgroundPathChange();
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
