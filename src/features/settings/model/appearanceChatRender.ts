import type { NewThreadBackgroundEffect } from "./backgroundEffectType";
import { gradientBlurCssVars } from "./chatBackground/effectParams";
import { backgroundSourceCss } from "./chatBackground/sources";
import { saveGlobalChatBackground } from "./chatBackground/legacy";
import {
  cssAdjustPropertiesForEffect,
  normalizeRenderAdjust,
  type RenderAdjust,
} from "./chatBackground/adjust";
import {
  applyPreparedNewThreadBackground,
  clearPreparedNewThreadBackground,
} from "./newThreadBackgroundEffects";
import type {
  BackgroundAdjust,
  BackgroundSource,
} from "./chatBackground/config";
import { isLightScheme } from "./appearancePreferences";
import {
  bumpChatBackgroundRevision,
  chatBackgroundImageRevision,
  chatBackgroundSrc,
  loadChatBackgroundEffectParams,
  loadChatBackgroundPath,
  loadChatBackgroundSource,
  loadNewThreadBackgroundEffect,
  notifyChatBackgroundLayout,
  notifyChatBackgroundPathChange,
  saveNewThreadBackgroundEffect,
} from "./appearanceChatBackground";
import { loadChatBackgroundAdjust } from "./appearanceChatLayout";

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
    bumpChatBackgroundRevision();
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

type ChatBackgroundRenderInput = {
  path: string;
  effect?: NewThreadBackgroundEffect;
  adjust?: BackgroundAdjust | RenderAdjust;
  /** 512 while a control is dragged, 2048 at rest. */
  maxSide?: number;
  params?: Record<string, number | string>;
};

export function renderChatBackground(input: ChatBackgroundRenderInput) {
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
    `${path}?v=${chatBackgroundImageRevision()}`,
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
  notifyChatBackgroundPathChange();
}

/** Stores every effect's values, so switching effects keeps each one. */
export function saveChatBackgroundEffectParams(
  value: Record<string, number | string>,
  maxSide?: number,
) {
  saveGlobalChatBackground({ v: 1, effectParams: value });
  applyNewThreadBackgroundEffect(loadNewThreadBackgroundEffect(), maxSide);
  notifyChatBackgroundPathChange();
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
