import { useEffect, useState, type ReactNode } from "react";
import { useLocale } from "../../../shared/lib/locale";
import { Loader } from "../../../shared/ui/icons";
import { Modal, ModalBody } from "../../../shared/ui/Modal";
import { SearchableSelect } from "../../../shared/ui/SearchableSelect";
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
  newThreadBackgroundEffectDescription,
  newThreadBackgroundEffectLabel,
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
import { ChatBackgroundPreview } from "../../settings/ui/ChatBackgroundPreview";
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
import { Segmented } from "../../settings/ui/controls";

type Props = {
  project: string;
  name: string;
  /**
   * Only the image can change: it shows as a dimmed Haze on every chat, and
   * nothing falls back to the global background. A Mono's chat is like this.
   */
  locked?: boolean;
  onClose: () => void;
};

/** What a locked background always looks like. */
const LOCKED_LOOK = {
  emptyOpacity: CHAT_BACKGROUND_OPACITY_DEFAULT,
  sessionOpacity: CHAT_BACKGROUND_OPACITY_DEFAULT,
  scope: "all",
  effect: "gradient-blur",
} as const;

function isNewThreadEffect(value: string): value is NewThreadBackgroundEffect {
  return NEW_THREAD_BACKGROUND_EFFECTS.some((option) => option === value);
}

export function ProjectBackgroundDialog({
  project,
  name,
  locked = false,
  onClose,
}: Props) {
  const { t } = useLocale();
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
  const previewAlt = imageSize
    ? t("settings.appearance.chat_background.preview.image_alt", {
        name,
        width: imageSize.width,
        height: imageSize.height,
      })
    : t("settings.appearance.chat_background.preview.image_alt_pending", {
        name,
      });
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
  const imageSource = source.kind === "image";
  const effectOptions =
    imageSource || source.kind === "none"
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

  return (
    <Modal
      title={t("project.bg.title")}
      description={t("project.bg.description", { name })}
      size="sm"
      onClose={onClose}
    >
      <ModalBody className="gap-5">
        <div>
          <div
            className={`overflow-hidden rounded-xl border border-content/10 ${previewEffect === "gradient-blur" && previewMode !== "image" ? "bg-background-base" : "bg-content/5"}`}
          >
            {previewImage ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-content/5 px-3 py-2">
                  <span className="text-[11px] font-medium text-content/50">
                    {t("settings.appearance.chat_background.preview.label")}
                  </span>
                  <Segmented
                    label={t(
                      "settings.appearance.chat_background.preview.selector",
                    )}
                    value={previewMode}
                    options={[
                      ...(originalSrc
                        ? [
                            {
                              value: "image" as const,
                              label: t(
                                "settings.appearance.chat_background.preview.full",
                              ),
                            },
                          ]
                        : []),
                      {
                        value: "empty" as const,
                        label: t(
                          "settings.appearance.chat_background.preview.empty",
                          { percent: Math.round(emptyOpacity * 100) },
                        ),
                      },
                      {
                        value: "session" as const,
                        label: t(
                          "settings.appearance.chat_background.preview.session",
                          { percent: Math.round(sessionOpacity * 100) },
                        ),
                      },
                    ]}
                    onChange={setPreviewMode}
                  />
                </div>
                <ChatBackgroundPreview
                  mode={previewMode}
                  original={originalSrc ?? undefined}
                  originalAlt={originalSrc ? previewAlt : undefined}
                  imageSize={imageSize}
                  chatAspect={pane.aspect}
                  paneWidth={pane.width}
                  paneHeight={pane.height}
                  stageHeight="11rem"
                  emptyOpacity={emptyOpacity}
                  sessionOpacity={sessionOpacity}
                  image={previewImage}
                  effect={previewEffect}
                  layout={previewLayout}
                  adjust={initial?.adjust}
                  effectParams={previewParams}
                />
              </>
            ) : (
              <div className="grid h-44 place-items-center text-[12px] text-content/40">
                {t("project.bg.empty")}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => void choose()}
            disabled={busy}
            className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-md border border-content/10 px-2.5 py-1.5 text-[12px] text-content/70 hover:bg-content/10 hover:text-content disabled:opacity-40"
          >
            {busy ? (
              <Loader className="size-3.5 animate-spin" aria-hidden />
            ) : null}
            {source.kind !== "none"
              ? t("project.bg.change")
              : t("project.bg.choose")}
          </button>
          <p className="mt-1.5 text-[11px] leading-relaxed text-content/45">
            {locked
              ? t("project.bg.locked_desc", { name })
              : source.kind !== "none"
                ? t("project.bg.overrides")
                : t("project.bg.follows")}
          </p>
          {error ? (
            <p role="alert" className="mt-1.5 text-[12px] text-red-400">
              {error}
            </p>
          ) : null}
        </div>

        {source.kind !== "none" && !locked ? (
          <>
            <div className="border-t border-stroke pt-4">
              <div className="flex items-center justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <span className="text-[13px] font-medium text-content">
                    {t("project.bg.effect.label")}
                  </span>
                  <p className="text-[11px] text-content/45 line-clamp-1">
                    {newThreadBackgroundEffectDescription(effect, t)}
                  </p>
                </div>
                <div className="w-36 shrink-0">
                  <SearchableSelect
                    label={t("project.bg.effect_label")}
                    variant="transparent"
                    value={effect}
                    options={effectOptions.map((option) => ({
                      value: option,
                      label: newThreadBackgroundEffectLabel(option, t),
                    }))}
                    onChange={(next) => {
                      if (isNewThreadEffect(next)) updateEffect(next);
                    }}
                    searchable={false}
                    align="end"
                  />
                </div>
              </div>
            </div>

            {paramSpecs.map((spec) => {
              const value = params[spec.key] ?? spec.default;
              const display =
                spec.step < 1 ? value.toFixed(2) : String(Math.round(value));
              return (
                <ProjectBackgroundRow key={spec.key} label={t(spec.labelKey)}>
                  <div className="flex w-56 items-center gap-3">
                    <input
                      type="range"
                      min={spec.min}
                      max={spec.max}
                      step={spec.step}
                      value={value}
                      aria-label={t(spec.labelKey)}
                      title={t(spec.descriptionKey)}
                      className="sidebar-opacity-slider min-w-0 flex-1"
                      onChange={(event) =>
                        updateEffectParam(spec.key, Number(event.target.value))
                      }
                    />
                    <span className="w-10 shrink-0 text-right text-[12px] tabular-nums text-content">
                      {display}
                      {spec.unit ?? ""}
                    </span>
                  </div>
                </ProjectBackgroundRow>
              );
            })}
          </>
        ) : null}

        {locked ? null : (
          <>
            <ProjectBackgroundRow label={t("project.bg.show_on")}>
              <div
                role="radiogroup"
                aria-label={t("project.bg.show_label")}
                className="grid w-44 grid-cols-2 gap-0.5 rounded-md border border-content/10 p-0.5 text-[12px]"
              >
                {[
                  {
                    value: "empty" as const,
                    label: t("project.bg.empty_only"),
                  },
                  { value: "all" as const, label: t("project.bg.all") },
                ].map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    role="radio"
                    aria-checked={scope === option.value}
                    onClick={() => updateScope(option.value)}
                    className={`rounded-[5px] px-1.5 py-1 ${
                      scope === option.value
                        ? "bg-selection text-content"
                        : "text-content/50 hover:text-content"
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </ProjectBackgroundRow>

            <ProjectBackgroundRow label={t("project.bg.empty_vis")}>
              <div className="flex w-56 items-center gap-3">
                <input
                  type="range"
                  min={Math.round(CHAT_BACKGROUND_OPACITY_MIN * 100)}
                  max={Math.round(CHAT_BACKGROUND_OPACITY_MAX * 100)}
                  value={Math.round(emptyOpacity * 100)}
                  aria-label={t("project.bg.empty_desc")}
                  className="sidebar-opacity-slider min-w-0 flex-1"
                  onChange={(event) =>
                    updateOpacity("empty", Number(event.target.value))
                  }
                />
                <span className="w-10 shrink-0 text-right text-[12px] tabular-nums text-content">
                  {Math.round(emptyOpacity * 100)}%
                </span>
              </div>
            </ProjectBackgroundRow>

            <ProjectBackgroundRow label={t("project.bg.session_vis")}>
              <div className="flex w-56 items-center gap-3">
                <input
                  type="range"
                  min={Math.round(CHAT_BACKGROUND_OPACITY_MIN * 100)}
                  max={Math.round(CHAT_BACKGROUND_OPACITY_MAX * 100)}
                  value={Math.round(sessionOpacity * 100)}
                  aria-label={t("project.bg.session_desc")}
                  className="sidebar-opacity-slider min-w-0 flex-1"
                  onChange={(event) =>
                    updateOpacity("session", Number(event.target.value))
                  }
                />
                <span className="w-10 shrink-0 text-right text-[12px] tabular-nums text-content">
                  {Math.round(sessionOpacity * 100)}%
                </span>
              </div>
            </ProjectBackgroundRow>
          </>
        )}

        {source.kind !== "none" ? (
          <button
            type="button"
            onClick={() => void removeImage()}
            disabled={busy}
            className="w-full rounded-md border border-content/10 px-2.5 py-1.5 text-[12px] text-red-400 hover:border-red-400/40 hover:bg-red-400/10 disabled:opacity-40"
          >
            {t("project.bg.remove")}
          </button>
        ) : null}
      </ModalBody>
    </Modal>
  );
}

function ProjectBackgroundRow({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4 border-t border-stroke pt-4">
      <span className="text-[13px] font-medium text-content">{label}</span>
      {children}
    </div>
  );
}
