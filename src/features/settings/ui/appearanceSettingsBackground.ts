import { useCallback, useState } from "react";
import {
  applyChatBackground,
  applyChatBackgroundEmptyOpacity,
  applyChatBackgroundFade,
  applyChatBackgroundScope,
  applyChatBackgroundSessionOpacity,
  loadChatBackgroundEmptyOpacity,
  loadChatBackgroundFade,
  loadChatBackgroundFixedOnSplit,
  loadChatBackgroundScope,
  loadChatBackgroundSessionOpacity,
  loadChatBackgroundSource,
  loadNewThreadBackgroundEffect,
  saveChatBackgroundEmptyOpacity,
  saveChatBackgroundFade,
  saveChatBackgroundFixedOnSplit,
  saveChatBackgroundScope,
  saveChatBackgroundSessionOpacity,
  saveChatBackgroundSource,
  setNewThreadBackgroundEffect,
  type ChatBackgroundScope,
  type NewThreadBackgroundEffect,
} from "../model/appearance";
import type { BackgroundSource } from "../model/chatBackground/config";
import {
  collectOrphanChatBackgrounds,
  pickAndSaveChatBackground,
  removeChatBackground,
} from "../../projects/model/chatBackground";
import { errorMessage } from "./formatError";
import { useBackgroundPresentation } from "./appearanceSettingsBackgroundPresentation";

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
  const {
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
    reload: reloadPresentation,
  } = useBackgroundPresentation(effect);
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

  /** Re-reads every background setting after a profile replaced the stored
   * configuration, so the controls show what is actually applied. */
  const reload = useCallback(() => {
    setSource(loadChatBackgroundSource());
    setEmptyOpacity(loadChatBackgroundEmptyOpacity());
    setSessionOpacity(loadChatBackgroundSessionOpacity());
    setFade(loadChatBackgroundFade());
    setScope(loadChatBackgroundScope());
    setFixedOnSplit(loadChatBackgroundFixedOnSplit());
    setEffect(loadNewThreadBackgroundEffect());
    reloadPresentation();
  }, [reloadPresentation]);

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
