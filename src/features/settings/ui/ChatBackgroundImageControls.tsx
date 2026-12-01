import { useLocale } from "../../../shared/lib/locale";
import { SecondaryButton } from "../../../shared/ui/SecondaryButton";
import {
  CHAT_BACKGROUND_DEFAULTS,
  type BackgroundAdjust,
} from "../model/chatBackground/config";
import type { ImageSize } from "../model/chatBackground/geometry";
import type { BackgroundLayout } from "../model/chatBackground/layout";
import { ChatBackgroundAdjustRows } from "./ChatBackgroundAdjustRows";
import { FocalPad } from "./ChatBackgroundFocalPad";
import { CardSection, ResetButton, Row, Slider } from "./controls";

/** File framing: zoom and the focal point, which share one block. */
export function ChatBackgroundFramingControls({
  src,
  imageSize,
  chatAspect,
  paneWidth,
  paneHeight,
  layout,
  onZoom,
  onFocal,
}: {
  src: string | null;
  imageSize: ImageSize | null;
  chatAspect: number;
  paneWidth: number;
  paneHeight: number;
  layout: BackgroundLayout;
  onZoom: (percent: number) => void;
  onFocal: (focal: { x: number; y: number }) => void;
}) {
  const { t } = useLocale();
  const zoom = Math.round(layout.zoom * 100);
  const focalX = Math.round(layout.focal.x * 100);
  const focalY = Math.round(layout.focal.y * 100);
  const changed =
    zoom !== Math.round(CHAT_BACKGROUND_DEFAULTS.zoom * 100) ||
    focalX !== Math.round(CHAT_BACKGROUND_DEFAULTS.focal.x * 100) ||
    focalY !== Math.round(CHAT_BACKGROUND_DEFAULTS.focal.y * 100);

  return (
    <CardSection
      title={t("settings.appearance.chat_background.section.framing")}
      action={
        <ResetButton
          label={t("settings.appearance.chat_background.framing.reset")}
          ariaLabel={t("settings.appearance.chat_background.restore.aria", {
            section: t("settings.appearance.chat_background.section.framing"),
          })}
          onClick={() => {
            onZoom(CHAT_BACKGROUND_DEFAULTS.zoom * 100);
            onFocal(CHAT_BACKGROUND_DEFAULTS.focal);
          }}
          disabled={!changed}
        />
      }
    >
      <Row
        label={t("settings.appearance.chat_background.zoom.label")}
        description={t(
          "settings.appearance.chat_background.zoom.description",
        )}
      >
        <Slider
          label={t("settings.appearance.chat_background.zoom.slider")}
          value={zoom}
          display={`${zoom}%`}
          min={100}
          max={400}
          onChange={onZoom}
          editable
          unit="%"
          valueLabel={t("settings.appearance.chat_background.value", {
            label: t("settings.appearance.chat_background.zoom.label"),
          })}
        />
      </Row>
      <div className="px-4 pt-3.5 pb-4">
        <div className="flex flex-wrap items-start gap-4">
          <FocalPad
            src={src}
            imageSize={imageSize}
            chatAspect={chatAspect}
            paneWidth={paneWidth}
            paneHeight={paneHeight}
            layout={layout}
            onChange={onFocal}
          />
          <div className="flex min-w-0 flex-1 flex-col items-end gap-2">
            <div className="w-full min-w-0">
              <div className="text-[13px] font-medium text-content">
                {t("settings.appearance.chat_background.focal.label")}
              </div>
              <p className="mt-1 text-[12px] leading-relaxed text-content/45">
                {t("settings.appearance.chat_background.focal.description")}
              </p>
            </div>
            <div className="flex w-full items-center justify-end gap-3">
              <span className="w-20 shrink-0 text-right text-[12px] text-content/45">
                {t(
                  "settings.appearance.chat_background.focal.horizontal.short",
                )}
              </span>
              <Slider
                label={t(
                  "settings.appearance.chat_background.focal.horizontal",
                )}
                value={focalX}
                display={`${focalX}%`}
                min={0}
                max={100}
                onChange={(percent) =>
                  onFocal({ ...layout.focal, x: percent / 100 })
                }
                editable
                unit="%"
                valueLabel={t("settings.appearance.chat_background.value", {
                  label: t(
                    "settings.appearance.chat_background.focal.horizontal",
                  ),
                })}
              />
            </div>
            <div className="flex w-full items-center justify-end gap-3">
              <span className="w-20 shrink-0 text-right text-[12px] text-content/45">
                {t(
                  "settings.appearance.chat_background.focal.vertical.short",
                )}
              </span>
              <Slider
                label={t("settings.appearance.chat_background.focal.vertical")}
                value={focalY}
                display={`${focalY}%`}
                min={0}
                max={100}
                onChange={(percent) =>
                  onFocal({ ...layout.focal, y: percent / 100 })
                }
                editable
                unit="%"
                valueLabel={t("settings.appearance.chat_background.value", {
                  label: t(
                    "settings.appearance.chat_background.focal.vertical",
                  ),
                })}
              />
            </div>
            <SecondaryButton
              onClick={() =>
                onFocal({ x: 0.5, y: 0.5 })
              }
              disabled={focalX === 50 && focalY === 50}
            >
              {t("settings.appearance.chat_background.focal.center")}
            </SecondaryButton>
          </div>
        </div>
      </div>
    </CardSection>
  );
}

/** Image-level adjustments, moved to the Effects tab. */
export function ChatBackgroundAdjustControls({
  adjust,
  onAdjust,
  onAdjustStart,
  onAdjustEnd,
}: {
  adjust: BackgroundAdjust;
  onAdjust: (patch: BackgroundAdjust) => void;
  onAdjustStart: () => void;
  onAdjustEnd: () => void;
}) {
  const { t } = useLocale();
  const defaults = CHAT_BACKGROUND_DEFAULTS.adjust;
  const changed =
    (adjust.blur ?? 0) !== defaults.blur ||
    (adjust.brightness ?? 1) !== defaults.brightness ||
    (adjust.contrast ?? 1) !== defaults.contrast ||
    (adjust.saturation ?? 1) !== defaults.saturation ||
    (adjust.vignette ?? 0) !== defaults.vignette ||
    (adjust.grain ?? 0) !== defaults.grain ||
    (adjust.tint?.amount ?? 0) > 0;

  return (
    <CardSection
      title={t("settings.appearance.chat_background.section.adjust")}
      action={
        <ResetButton
          label={t("settings.appearance.chat_background.restore")}
          ariaLabel={t("settings.appearance.chat_background.restore.aria", {
            section: t("settings.appearance.chat_background.section.adjust"),
          })}
          onClick={() =>
            onAdjust({
              blur: 0,
              brightness: 1,
              contrast: 1,
              saturation: 1,
              tint: undefined,
              vignette: 0,
              grain: 0,
            })
          }
          disabled={!changed}
        />
      }
    >
      <ChatBackgroundAdjustRows
        adjust={adjust}
        onAdjust={onAdjust}
        onAdjustStart={onAdjustStart}
        onAdjustEnd={onAdjustEnd}
      />
    </CardSection>
  );
}
