import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  isLightScheme,
  SCHEME_CHANGE_EVENT,
  type NewThreadBackgroundEffect,
} from "../../settings/model/appearance";
import {
  normalizeRenderAdjust,
  renderAdjustKey,
  type RenderAdjust,
} from "../../settings/model/chatBackground/adjust";
import type { BackgroundAdjust } from "../../settings/model/chatBackground/config";
import { effectParamKey } from "../../settings/model/chatBackground/effectParams";
import { prepareNewThreadBackgroundEffect } from "../../settings/model/newThreadBackgroundEffects";
import { projectChatBackgroundSrc } from "../model/chatBackground";

function subscribeScheme(listener: () => void) {
  window.addEventListener(SCHEME_CHANGE_EVENT, listener);
  return () => window.removeEventListener(SCHEME_CHANGE_EVENT, listener);
}

/** Returns a pane-local image URL, leaving the global background untouched. */
export function useProjectBackgroundEffect(
  path: string | null,
  effect: NewThreadBackgroundEffect,
  revision: number,
  adjust?: BackgroundAdjust | RenderAdjust,
  maxSide?: number,
  params?: Record<string, number | string>,
): string | null {
  const light = useSyncExternalStore(
    subscribeScheme,
    isLightScheme,
    () => false,
  );
  const src = path ? projectChatBackgroundSrc(path, revision) : null;
  const sourceKey = path ? `${path}?v=${revision}` : null;
  const themeKey =
    effect === "dither" || effect === "none" || effect === "gradient-blur"
      ? false
      : light;
  const adjustKey = renderAdjustKey(adjust);
  const paramsKey = effectParamKey(effect, params);
  const normalized = useMemo(
    () => normalizeRenderAdjust(adjust),
    // The key is the stable value; `adjust` itself is a fresh object per render.
    [adjustKey],
  );
  const key = sourceKey
    ? `${sourceKey}:${effect}:${themeKey}:${maxSide ?? 2048}:${adjustKey}:${paramsKey}`
    : null;
  const [prepared, setPrepared] = useState<{
    key: string;
    url: string;
  } | null>(null);

  useEffect(() => {
    if (
      !sourceKey ||
      !src ||
      effect === "none" ||
      effect === "gradient-blur" ||
      !key
    )
      return;
    let cancelled = false;
    let objectUrl: string | null = null;
    const controller = new AbortController();
    void prepareNewThreadBackgroundEffect(sourceKey, src, effect, themeKey, {
      adjust: normalized,
      params,
      maxSide,
      signal: controller.signal,
    })
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setPrepared({ key, url: objectUrl });
      })
      .catch(() => {
        if (!cancelled && !controller.signal.aborted) {
          setPrepared({ key, url: src });
        }
      });
    return () => {
      cancelled = true;
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [sourceKey, src, effect, themeKey, key, maxSide, adjustKey, paramsKey, normalized]);

  if (!src || effect === "none" || effect === "gradient-blur") return src;
  return prepared?.key === key ? prepared.url : null;
}
