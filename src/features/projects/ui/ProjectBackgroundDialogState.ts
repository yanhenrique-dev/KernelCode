import { useEffect, useState } from "react";
import {
  CHAT_BACKGROUND_OPACITY_DEFAULT,
  CHAT_BACKGROUND_OPACITY_MAX,
  CHAT_BACKGROUND_OPACITY_MIN,
  chatBackgroundSrc,
  loadChatBackgroundEffectParams,
  loadChatBackgroundEmptyOpacity,
  loadChatBackgroundPath,
  loadChatBackgroundSource,
  loadChatBackgroundSessionOpacity,
  loadChatBackgroundScope,
  loadNewThreadBackgroundEffect,
  NEW_THREAD_BACKGROUND_EFFECT_DEFAULT,
  NEW_THREAD_BACKGROUND_EFFECTS,
  type ChatBackgroundScope,
  type NewThreadBackgroundEffect,
} from "../../settings/model/appearance";
import {
  clearProjectChatBackground,
  collectOrphanChatBackgrounds,
  pickAndSaveProjectChatBackground,
  projectChatBackgroundSrc,
} from "../model/chatBackground";
import {
  clearProjectChatBackgroundSetting,
  loadProjectChatBackgroundSettings,
  projectChatBackgroundImageRevision,
  saveProjectChatBackgroundSettings,
} from "../model/projectChatBackground";
import { useProjectBackgroundEffect } from "./useProjectBackgroundEffect";
import {
  useChatPaneMetrics,
  useImageSize,
} from "../../settings/ui/useChatBackgroundPreview";
import {
  BACKGROUND_LAYOUT_DEFAULT,
  type BackgroundLayout,
} from "../../settings/model/chatBackground/layout";
import type { BackgroundSource } from "../../settings/model/chatBackground/config";
import {
  effectParamSpecs,
  normalizeEffectParams,
  withEffectParam,
} from "../../settings/model/chatBackground/effectParams";
import { backgroundSourceCss } from "../../settings/model/chatBackground/sources";

/** What a locked background always looks like. */
const LOCKED_LOOK = {
  emptyOpacity: CHAT_BACKGROUND_OPACITY_DEFAULT,
  sessionOpacity: CHAT_BACKGROUND_OPACITY_DEFAULT,
  scope: "all",
  effect: "gradient-blur",
} as const;

/**
 * State, derived preview values and persistence for the project background
 * dialog. The component keeps only the composition and markup.
 */
export function useProjectBackgroundDialog(project: string, locked: boolean) {
  const initial = loadProjectChatBackgroundSettings(project);
  const [source, setSource] = useState<BackgroundSource>(
    initial?.source ?? { kind: "none" },
  );
  const path = source.kind === "image" ? source.path : null;
  const [emptyOpacity, setEmptyOpacity] = useState(
    locked
      ? LOCKED_LOOK.emptyOpacity
      : (initial?.emptyOpacity ?? loadChatBackgroundEmptyOpacity()),
  );
  const [sessionOpacity, setSessionOpacity] = useState(
    locked
      ? LOCKED_LOOK.sessionOpacity
      : (initial?.sessionOpacity ?? loadChatBackgroundSessionOpacity()),
  );
  const [scope, setScope] = useState<ChatBackgroundScope>(
    locked ? LOCKED_LOOK.scope : (initial?.scope ?? loadChatBackgroundScope()),
  );
  const [effect, setEffect] = useState<NewThreadBackgroundEffect>(
    locked
      ? LOCKED_LOOK.effect
      : (initial?.effect ?? NEW_THREAD_BACKGROUND_EFFECT_DEFAULT),
  );
  const [effectParams, setEffectParams] = useState<Record<
    string,
    number | string
  >>(initial?.effectParams ?? loadChatBackgroundEffectParams());
  const [revision, setRevision] = useState(projectChatBackgroundImageRevision);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const previewLayout: BackgroundLayout = {
    fit: initial?.fit ?? BACKGROUND_LAYOUT_DEFAULT.fit,
    zoom: initial?.zoom ?? BACKGROUND_LAYOUT_DEFAULT.zoom,
    focal: initial?.focal ?? BACKGROUND_LAYOUT_DEFAULT.focal,
    mirror: initial?.mirror ?? BACKGROUND_LAYOUT_DEFAULT.mirror,
  };
  const globalPath = loadChatBackgroundPath();
  const globalSource = loadChatBackgroundSource();
  const effectPreviewSrc = useProjectBackgroundEffect(
    path,
    effect,
    revision,
    initial?.adjust,
    undefined,
    effectParams,
  );
  const projectPreview = path
    ? `url(${JSON.stringify(effectPreviewSrc ?? projectChatBackgroundSrc(path, revision))})`
    : backgroundSourceCss(source);
  const globalPreview = globalPath
    ? `url(${JSON.stringify(chatBackgroundSrc(globalPath))})`
    : backgroundSourceCss(globalSource);
  const previewImage = projectPreview ?? (locked ? null : globalPreview);
  const originalSrc = path
    ? projectChatBackgroundSrc(path, revision)
    : !locked && globalPath
      ? chatBackgroundSrc(globalPath)
      : null;
  const imageSize = useImageSize(originalSrc);
  const pane = useChatPaneMetrics();
  const [previewMode, setPreviewMode] = useState<
    "image" | "empty" | "session"
  >(originalSrc ? "image" : "empty");
  useEffect(() => {
    if (originalSrc) setPreviewMode("image");
    else
      setPreviewMode((current) =>
        current === "image" ? "empty" : current,
      );
  }, [originalSrc]);
  const previewEffect =
    source.kind !== "none" || locked
      ? effect
      : loadNewThreadBackgroundEffect();
  const previewParams =
    source.kind !== "none" || locked
      ? effectParams
      : loadChatBackgroundEffectParams();
  const params = normalizeEffectParams(effect, effectParams);
  const paramSpecs = effectParamSpecs(effect);
  const hasSource = source.kind !== "none";
  const effectOptions =
    source.kind === "image" || source.kind === "none"
      ? NEW_THREAD_BACKGROUND_EFFECTS
      : NEW_THREAD_BACKGROUND_EFFECTS.filter(
          (option) => option === "none" || option === "gradient-blur",
        );

  const save = (
    nextSource: BackgroundSource,
    nextEmptyOpacity: number,
    nextSessionOpacity: number,
    nextScope: ChatBackgroundScope,
    nextEffect: NewThreadBackgroundEffect,
    imageChanged = false,
    nextEffectParams = effectParams,
  ) => {
    saveProjectChatBackgroundSettings(
      project,
      {
        source: nextSource,
        path: nextSource.kind === "image" ? nextSource.path : "",
        emptyOpacity: nextEmptyOpacity,
        sessionOpacity: nextSessionOpacity,
        scope: nextScope,
        effect: nextEffect,
        effectParams: nextEffectParams,
      },
      imageChanged,
    );
    setRevision(projectChatBackgroundImageRevision());
  };

  const choose = async () => {
    setBusy(true);
    setError(null);
    try {
      const nextPath = await pickAndSaveProjectChatBackground(project);
      if (!nextPath) return;
      const nextSource: BackgroundSource = { kind: "image", path: nextPath };
      save(nextSource, emptyOpacity, sessionOpacity, scope, effect, true);
      setSource(nextSource);
      if (path) void collectOrphanChatBackgrounds().catch(() => undefined);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  const removeImage = async () => {
    setBusy(true);
    setError(null);
    try {
      await clearProjectChatBackground(project);
      clearProjectChatBackgroundSetting(project);
      setSource({ kind: "none" });
      void collectOrphanChatBackgrounds().catch(() => undefined);
      if (!locked) {
        setEmptyOpacity(loadChatBackgroundEmptyOpacity());
        setSessionOpacity(loadChatBackgroundSessionOpacity());
        setScope(loadChatBackgroundScope());
        setEffect(NEW_THREAD_BACKGROUND_EFFECT_DEFAULT);
      }
      setRevision(projectChatBackgroundImageRevision());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  const updateOpacity = (kind: "empty" | "session", percent: number) => {
    const next = Math.min(
      CHAT_BACKGROUND_OPACITY_MAX,
      Math.max(CHAT_BACKGROUND_OPACITY_MIN, percent / 100),
    );
    const nextEmptyOpacity = kind === "empty" ? next : emptyOpacity;
    const nextSessionOpacity = kind === "session" ? next : sessionOpacity;
    if (kind === "empty") setEmptyOpacity(next);
    else setSessionOpacity(next);
    if (source.kind !== "none") {
      save(source, nextEmptyOpacity, nextSessionOpacity, scope, effect);
    }
  };

  const updateScope = (next: ChatBackgroundScope) => {
    setScope(next);
    if (source.kind !== "none") {
      save(source, emptyOpacity, sessionOpacity, next, effect);
    }
  };

  const updateEffect = (next: NewThreadBackgroundEffect) => {
    setEffect(next);
    if (source.kind !== "none") {
      save(source, emptyOpacity, sessionOpacity, scope, next);
    }
  };

  const updateEffectParam = (key: string, value: number) => {
    const next = withEffectParam(effectParams, effect, key, value);
    setEffectParams(next);
    if (source.kind !== "none") {
      save(
        source,
        emptyOpacity,
        sessionOpacity,
        scope,
        effect,
        false,
        next,
      );
    }
  };

  return {
    busy,
    error,
    source,
    hasSource,
    emptyOpacity,
    sessionOpacity,
    scope,
    effect,
    effectOptions,
    params,
    paramSpecs,
    previewImage,
    originalSrc,
    imageSize,
    pane,
    previewMode,
    setPreviewMode,
    previewEffect,
    previewParams,
    previewLayout,
    adjust: initial?.adjust,
    choose,
    removeImage,
    updateOpacity,
    updateScope,
    updateEffect,
    updateEffectParam,
  };
}
