import { useLocale } from "../../../shared/lib/locale";
import { Loader } from "../../../shared/ui/icons";
import { ChatBackgroundPreview } from "../../settings/ui/ChatBackgroundPreview";
import type { ChatBackgroundPreviewMode } from "../../settings/ui/ChatBackgroundPreview";
import type { NewThreadBackgroundEffect } from "../../settings/model/appearance";
import type { ImageSize } from "../../settings/model/chatBackground/geometry";
import type { BackgroundLayout } from "../../settings/model/chatBackground/layout";
import type { BackgroundAdjust } from "../../settings/model/chatBackground/config";
import { Segmented } from "../../settings/ui/controls";

type Props = {
  name: string;
  locked: boolean;
  busy: boolean;
  error: string | null;
  hasSource: boolean;
  previewImage: string | null;
  originalSrc: string | null;
  imageSize: ImageSize | null;
  pane: { width: number; height: number; aspect: number };
  previewMode: ChatBackgroundPreviewMode;
  onPreviewModeChange: (mode: ChatBackgroundPreviewMode) => void;
  emptyOpacity: number;
  sessionOpacity: number;
  previewEffect: NewThreadBackgroundEffect;
  effectParams: Record<string, number | string>;
  layout: BackgroundLayout;
  adjust?: BackgroundAdjust;
  onChoose: () => Promise<void>;
};

/** Preview stage, image picker and the source's explanatory line. */
export function ProjectBackgroundDialogPreview({
  name,
  locked,
  busy,
  error,
  hasSource,
  previewImage,
  originalSrc,
  imageSize,
  pane,
  previewMode,
  onPreviewModeChange,
  emptyOpacity,
  sessionOpacity,
  previewEffect,
  effectParams,
  layout,
  adjust,
  onChoose,
}: Props) {
  const { t } = useLocale();
  const previewAlt = imageSize
    ? t("settings.appearance.chat_background.preview.image_alt", {
        name,
        width: imageSize.width,
        height: imageSize.height,
      })
    : t("settings.appearance.chat_background.preview.image_alt_pending", {
        name,
      });

  return (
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
                onChange={onPreviewModeChange}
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
              layout={layout}
              adjust={adjust}
              effectParams={effectParams}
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
        onClick={() => void onChoose()}
        disabled={busy}
        className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-md border border-content/10 px-2.5 py-1.5 text-[12px] text-content/70 hover:bg-content/10 hover:text-content disabled:opacity-40"
      >
        {busy ? (
          <Loader className="size-3.5 animate-spin" aria-hidden />
        ) : null}
        {hasSource ? t("project.bg.change") : t("project.bg.choose")}
      </button>
      <p className="mt-1.5 text-[11px] leading-relaxed text-content/45">
        {locked
          ? t("project.bg.locked_desc", { name })
          : hasSource
            ? t("project.bg.overrides")
            : t("project.bg.follows")}
      </p>
      {error ? (
        <p role="alert" className="mt-1.5 text-[12px] text-red-400">
          {error}
        </p>
      ) : null}
    </div>
  );
}
