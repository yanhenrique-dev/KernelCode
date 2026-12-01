import { useLocale } from "../../../shared/lib/locale";
import { ImagePlus, Loader } from "../../../shared/ui/icons";
import { SecondaryButton } from "../../../shared/ui/SecondaryButton";
import { ChatBackgroundPreview } from "./ChatBackgroundPreview";
import type { AppearanceSettings } from "./appearanceSettings";
import { Segmented } from "./controls";
import type { ChatBackgroundCardState } from "./useChatBackgroundCardState";

/** The preview at the top of the card, or the choose prompt while there is no
 * background at all. */
export function ChatBackgroundPreviewPanel({
  background,
  state,
}: {
  background: AppearanceSettings["background"];
  state: ChatBackgroundCardState;
}) {
  const { t } = useLocale();
  const {
    src,
    hasImage,
    hasSource,
    sourceCss,
    previewMode,
    setPreviewMode,
    previewEffectSrc,
    imageSize,
    previewAlt,
    emptyVisibility,
    sessionVisibility,
    pane,
    busy,
  } = state;

  return (
    <div className="border-b border-content/5 p-4 last:border-b-0">
      <div className="overflow-hidden rounded-lg border border-content/10">
        {hasSource ? (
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
                  ...(hasImage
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
                    value: "empty",
                    label: t(
                      "settings.appearance.chat_background.preview.empty",
                      { percent: emptyVisibility },
                    ),
                  },
                  {
                    value: "session",
                    label: t(
                      "settings.appearance.chat_background.preview.session",
                      { percent: sessionVisibility },
                    ),
                  },
                ]}
                onChange={setPreviewMode}
              />
            </div>
            <div
              className={
                background.effect === "gradient-blur" && previewMode !== "image"
                  ? "bg-background-base"
                  : undefined
              }
              data-chat-bg-preview
            >
              <ChatBackgroundPreview
                mode={previewMode}
                original={hasImage ? (src ?? undefined) : undefined}
                originalAlt={hasImage ? previewAlt : undefined}
                imageSize={imageSize}
                chatAspect={pane.aspect}
                paneWidth={pane.width}
                paneHeight={pane.height}
                emptyOpacity={background.emptyOpacity}
                sessionOpacity={background.sessionOpacity}
                image={
                  previewEffectSrc ??
                  (hasImage ? undefined : (sourceCss ?? undefined))
                }
                effect={background.effect}
                layout={background.layout}
                adjust={background.adjust}
              />
              {hasImage && previewMode === "image" ? (
                <div className="flex items-start gap-1.5 border-t border-content/5 px-3 py-1.5 text-[11px] leading-relaxed text-content/45">
                  <span
                    aria-hidden
                    className="mt-px grid size-3.5 shrink-0 place-items-center rounded-full border border-content/15 text-[9px] leading-none"
                  >
                    i
                  </span>
                  <span>
                    {t(
                      "settings.appearance.chat_background.preview.frame_help",
                    )}
                  </span>
                </div>
              ) : null}
            </div>
          </>
        ) : (
          <div className="p-3">
            <div className="flex flex-wrap items-center gap-3">
              <span
                aria-hidden
                className="grid size-8 shrink-0 place-items-center rounded-md border border-content/10 text-content/50"
              >
                <ImagePlus aria-hidden className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[12px] font-medium text-content/75">
                  {t("settings.appearance.chat_background.presets.title")}
                </p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-content/45">
                  {t("settings.appearance.chat_background.presets.description")}
                </p>
              </div>
              <SecondaryButton
                emphasis
                onClick={() => void background.onChoose()}
                disabled={busy}
              >
                {busy ? (
                  <Loader className="size-3.5 animate-spin" aria-hidden />
                ) : (
                  <ImagePlus className="size-3.5" aria-hidden />
                )}
                {t("settings.appearance.chat_background.choose")}
              </SecondaryButton>
            </div>
          </div>
        )}
      </div>
      {background.error ? (
        <p role="alert" className="mt-2 text-[12px] text-red-400">
          {background.error}
        </p>
      ) : null}
    </div>
  );
}
