import { useCallback, useEffect, useRef, useState } from "react";
import {
  applyChatBackgroundAdjust,
  loadChatBackgroundAdjust,
  loadChatBackgroundEffectParams,
  loadChatBackgroundLayout,
  loadChatBackgroundMotion,
  saveChatBackgroundAdjust,
  saveChatBackgroundEffectParams,
  saveChatBackgroundFit,
  saveChatBackgroundFocal,
  saveChatBackgroundMirror,
  saveChatBackgroundZoom,
  type NewThreadBackgroundEffect,
} from "../model/appearance";
import type {
  BackgroundAdjust,
  BackgroundFit,
} from "../model/chatBackground/config";
import { withEffectParam } from "../model/chatBackground/effectParams";
import type { BackgroundLayout } from "../model/chatBackground/layout";

/**
 * The image presentation of the chat background: the effect parameters, the
 * layout transform and the colour adjustment. The source of the image and the
 * scrims live in `useBackgroundSettings`, which owns this hook.
 */
export function useBackgroundPresentation(effect: NewThreadBackgroundEffect) {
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

  /** Re-reads every image presentation setting after a profile replaced the
   * stored configuration, so the controls show what is actually applied. */
  const reload = useCallback(() => {
    const nextAdjust = loadChatBackgroundAdjust();
    const nextEffectParams = loadChatBackgroundEffectParams();
    adjustRef.current = nextAdjust;
    effectParamsRef.current = nextEffectParams;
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
    layout,
    adjust,
    effectParams,
    motion,
    onEffectParam,
    onEffectParamStart,
    onEffectParamEnd,
    onResetEffectParams,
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
