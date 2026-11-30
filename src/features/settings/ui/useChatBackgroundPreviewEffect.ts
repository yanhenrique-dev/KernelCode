import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  isLightScheme,
  SCHEME_CHANGE_EVENT,
  type NewThreadBackgroundEffect,
} from "../model/appearance";
import {
  normalizeRenderAdjust,
  renderAdjustKey,
  type RenderAdjust,
} from "../model/chatBackground/adjust";
import type { BackgroundAdjust } from "../model/chatBackground/config";
import { effectParamKey } from "../model/chatBackground/effectParams";
import { prepareNewThreadBackgroundEffect } from "../model/newThreadBackgroundEffects";

const PREVIEW_MAX_SIDE = 512;

function subscribeScheme(listener: () => void) {
  window.addEventListener(SCHEME_CHANGE_EVENT, listener);
  return () => window.removeEventListener(SCHEME_CHANGE_EVENT, listener);
}

/** Pane-local preview render: small enough for the card, never the global 2048px image. */
export function useChatBackgroundPreviewEffect(
  src: string | null,
  effect: NewThreadBackgroundEffect,
  adjust?: BackgroundAdjust | RenderAdjust,
  params?: Record<string, number | string>,
): string | null {
  const light = useSyncExternalStore(
    subscribeScheme,
    isLightScheme,
    () => false,
  );
  const themeKey =
    effect === "dither" || effect === "none" || effect === "gradient-blur"
      ? false
      : light;
  const adjustKey = renderAdjustKey(adjust);
  const paramsKey = effectParamKey(effect, params);
  const normalized = useMemo(
    () => normalizeRenderAdjust(adjust),
    [adjustKey],
  );
  const key = src
    ? `${src}:${effect}:${themeKey}:${PREVIEW_MAX_SIDE}:${adjustKey}:${paramsKey}`
    : null;
  const [prepared, setPrepared] = useState<{ key: string; url: string } | null>(
    null,
  );

  useEffect(() => {
    if (!src || !key || effect === "none" || effect === "gradient-blur")
      return;
    let cancelled = false;
    let objectUrl: string | null = null;
    const controller = new AbortController();
    void prepareNewThreadBackgroundEffect(src, src, effect, themeKey, {
      adjust: normalized,
      params,
      maxSide: PREVIEW_MAX_SIDE,
      signal: controller.signal,
    })
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setPrepared({ key, url: objectUrl });
      })
      .catch(() => {
        if (!cancelled && !controller.signal.aborted)
          setPrepared({ key, url: src });
      });
    return () => {
      cancelled = true;
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [src, key, effect, themeKey, adjustKey, paramsKey, normalized]);

  if (!src || effect === "none" || effect === "gradient-blur") return src;
  // Keep the original visible while the small render is pending or failed;
  // an empty stage reads as a broken wallpaper, not as "still preparing".
  return prepared?.key === key ? prepared.url : src;
}
