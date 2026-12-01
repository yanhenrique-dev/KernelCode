import { useRef, useState } from "react";
import { useLocale } from "../../../shared/lib/locale";
import {
  ColorPickerPopover,
  ColorSwatchRow,
} from "../../../shared/ui/ColorPickerPopover";
import { Popover } from "../../../shared/ui/Popover";
import { ACCENT_COLOR_DEFAULT } from "../model/appearance";

const ACCENT_COLOR_PRESETS = [
  "#4da3f5",
  "#8b5cf6",
  "#ec4899",
  "#ef4444",
  "#f59e0b",
  "#10b981",
] as const;

export function AccentColorPicker({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (value: string | null) => void;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const colorIndex = value
    ? ACCENT_COLOR_PRESETS.findIndex((preset) => preset === value)
    : -1;
  const presetIndex = value == null ? 0 : colorIndex >= 0 ? colorIndex + 1 : -1;

  return (
    <div ref={root} className="w-48">
      <ColorSwatchRow
        colors={["var(--color-content)", ...ACCENT_COLOR_PRESETS]}
        labels={[
          t("settings.appearance.diff_palette.default"),
          t("settings.accent.blue"),
          t("settings.accent.violet"),
          t("settings.accent.pink"),
          t("settings.accent.red"),
          t("settings.accent.orange"),
          t("settings.accent.green"),
        ]}
        colorIndex={presetIndex >= 0 ? presetIndex : undefined}
        customColor={presetIndex < 0 ? (value ?? undefined) : undefined}
        customPickerOpen={open}
        onPickIndex={(index) => {
          setOpen(false);
          onChange(
            index === 0
              ? ACCENT_COLOR_DEFAULT
              : (ACCENT_COLOR_PRESETS[index - 1] ?? ACCENT_COLOR_PRESETS[0]),
          );
        }}
        onToggleCustom={() => setOpen((current) => !current)}
      />
      {open ? (
        <Popover
          anchor={root}
          side="bottom"
          align="end"
          width={248}
          onDismiss={() => setOpen(false)}
          className="bg-background-base p-2"
        >
          <div className="mb-2 flex items-center justify-between px-0.5">
            <span className="text-[11px] font-medium text-content/55">
              {t("picker.color.custom")}
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded px-1 py-0.5 text-[11px] text-content/45 hover:bg-content/5 hover:text-content focus-visible:outline-2 focus-visible:outline-accent"
            >
              {t("settings.common.close")}
            </button>
          </div>
          <ColorPickerPopover
            bare
            value={value ?? ACCENT_COLOR_PRESETS[0]}
            onChange={onChange}
          />
        </Popover>
      ) : null}
    </div>
  );
}
