import { useRef, useState } from "react";
import { useLocale } from "../../../shared/lib/locale";
import { ColorPickerPopover } from "../../../shared/ui/ColorPickerPopover";
import { Popover } from "../../../shared/ui/Popover";
import type { BackgroundAdjust } from "../model/chatBackground/config";
import { Row, Slider } from "./controls";

function TintColorButton({
  color,
  onColor,
}: {
  color: string;
  onColor: (color: string) => void;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLSpanElement>(null);
  return (
    <span ref={root} className="inline-flex align-middle">
      <button
        type="button"
        aria-label={t("settings.appearance.chat_background.adjust.tint.color")}
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        className="size-4 rounded-full border border-content/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        style={{ background: color }}
      />
      <Popover
        open={open}
        anchor={root}
        side="bottom"
        align="start"
        width={248}
        onDismiss={() => setOpen(false)}
        className="px-2 pb-2"
      >
        <ColorPickerPopover value={color} onChange={onColor} />
      </Popover>
    </span>
  );
}

/** The adjustment sliders and the tint color picker, without the card shell. */
export function ChatBackgroundAdjustRows({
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
  const tint = adjust.tint ?? { color: "#000000", amount: 0 };

  return (
    <>
      <Row
        label={t("settings.appearance.chat_background.adjust.blur.label")}
        description={t(
          "settings.appearance.chat_background.adjust.blur.description",
        )}
      >
        <Slider
          label={t("settings.appearance.chat_background.adjust.blur.slider")}
          value={adjust.blur ?? 0}
          display={`${adjust.blur ?? 0}px`}
          min={0}
          max={40}
          onChange={(blur) => onAdjust({ blur })}
          onStart={onAdjustStart}
          onEnd={onAdjustEnd}
          editable
          unit="px"
          valueLabel={t("settings.appearance.chat_background.value", {
            label: t("settings.appearance.chat_background.adjust.blur.label"),
          })}
        />
      </Row>
      <Row
        label={t("settings.appearance.chat_background.adjust.brightness.label")}
        description={t(
          "settings.appearance.chat_background.adjust.brightness.description",
        )}
      >
        <Slider
          label={t(
            "settings.appearance.chat_background.adjust.brightness.slider",
          )}
          value={Math.round((adjust.brightness ?? 1) * 100)}
          display={`${Math.round((adjust.brightness ?? 1) * 100)}%`}
          min={50}
          max={150}
          onChange={(percent) => onAdjust({ brightness: percent / 100 })}
          onStart={onAdjustStart}
          onEnd={onAdjustEnd}
          editable
          unit="%"
          valueLabel={t("settings.appearance.chat_background.value", {
            label: t(
              "settings.appearance.chat_background.adjust.brightness.label",
            ),
          })}
        />
      </Row>
      <Row
        label={t("settings.appearance.chat_background.adjust.contrast.label")}
        description={t(
          "settings.appearance.chat_background.adjust.contrast.description",
        )}
      >
        <Slider
          label={t(
            "settings.appearance.chat_background.adjust.contrast.slider",
          )}
          value={Math.round((adjust.contrast ?? 1) * 100)}
          display={`${Math.round((adjust.contrast ?? 1) * 100)}%`}
          min={50}
          max={150}
          onChange={(percent) => onAdjust({ contrast: percent / 100 })}
          onStart={onAdjustStart}
          onEnd={onAdjustEnd}
          editable
          unit="%"
          valueLabel={t("settings.appearance.chat_background.value", {
            label: t(
              "settings.appearance.chat_background.adjust.contrast.label",
            ),
          })}
        />
      </Row>
      <Row
        label={t("settings.appearance.chat_background.adjust.saturation.label")}
        description={t(
          "settings.appearance.chat_background.adjust.saturation.description",
        )}
      >
        <Slider
          label={t(
            "settings.appearance.chat_background.adjust.saturation.slider",
          )}
          value={Math.round((adjust.saturation ?? 1) * 100)}
          display={`${Math.round((adjust.saturation ?? 1) * 100)}%`}
          min={0}
          max={200}
          onChange={(percent) => onAdjust({ saturation: percent / 100 })}
          onStart={onAdjustStart}
          onEnd={onAdjustEnd}
          editable
          unit="%"
          valueLabel={t("settings.appearance.chat_background.value", {
            label: t(
              "settings.appearance.chat_background.adjust.saturation.label",
            ),
          })}
        />
      </Row>
      <Row
        label={
          <span className="inline-flex items-center gap-2">
            {t("settings.appearance.chat_background.adjust.tint.label")}
            <TintColorButton
              color={tint.color}
              onColor={(color) =>
                onAdjust({ tint: { color, amount: tint.amount } })
              }
            />
          </span>
        }
        description={t(
          "settings.appearance.chat_background.adjust.tint.description",
        )}
      >
        <Slider
          label={t("settings.appearance.chat_background.adjust.tint.amount")}
          value={Math.round(tint.amount * 100)}
          display={`${Math.round(tint.amount * 100)}%`}
          min={0}
          max={100}
          onChange={(percent) =>
            onAdjust({ tint: { color: tint.color, amount: percent / 100 } })
          }
          onStart={onAdjustStart}
          onEnd={onAdjustEnd}
          editable
          unit="%"
          valueLabel={t("settings.appearance.chat_background.value", {
            label: t("settings.appearance.chat_background.adjust.tint.amount"),
          })}
        />
      </Row>
      <Row
        label={t("settings.appearance.chat_background.adjust.vignette.label")}
        description={t(
          "settings.appearance.chat_background.adjust.vignette.description",
        )}
      >
        <Slider
          label={t(
            "settings.appearance.chat_background.adjust.vignette.slider",
          )}
          value={Math.round((adjust.vignette ?? 0) * 100)}
          display={`${Math.round((adjust.vignette ?? 0) * 100)}%`}
          min={0}
          max={100}
          onChange={(percent) => onAdjust({ vignette: percent / 100 })}
          onStart={onAdjustStart}
          onEnd={onAdjustEnd}
          editable
          unit="%"
          valueLabel={t("settings.appearance.chat_background.value", {
            label: t(
              "settings.appearance.chat_background.adjust.vignette.label",
            ),
          })}
        />
      </Row>
      <Row
        label={t("settings.appearance.chat_background.adjust.grain.label")}
        description={t(
          "settings.appearance.chat_background.adjust.grain.description",
        )}
      >
        <Slider
          label={t("settings.appearance.chat_background.adjust.grain.slider")}
          value={Math.round((adjust.grain ?? 0) * 100)}
          display={`${Math.round((adjust.grain ?? 0) * 100)}%`}
          min={0}
          max={100}
          onChange={(percent) => onAdjust({ grain: percent / 100 })}
          onStart={onAdjustStart}
          onEnd={onAdjustEnd}
          editable
          unit="%"
          valueLabel={t("settings.appearance.chat_background.value", {
            label: t("settings.appearance.chat_background.adjust.grain.label"),
          })}
        />
      </Row>
    </>
  );
}
