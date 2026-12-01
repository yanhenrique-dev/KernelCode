import { useLayoutEffect, useRef, useState } from "react";
import { MONO_COLORS } from "../model/mono";
import {
  ColorPickerPopover,
  ColorSwatchRow,
} from "../../../shared/ui/ColorPickerPopover";
import { normalizeHex } from "../../../shared/lib/colorUtils";
import { useLocale } from "../../../shared/lib/locale";
import { Popover } from "../../../shared/ui/Popover";
import { ProjectMascot } from "../../projects/ui/ProjectMascot";
import {
  effectivePets,
  subscribePets,
} from "../../projects/model/customPets";

export function MascotPicker({
  current,
  color,
  onPick,
  columns = 10,
}: {
  current: string;
  color: string;
  onPick: (mascot: string) => void;
  /** Five lays them out as larger tiles, for a popover of their own. */
  columns?: 5 | 8 | 10;
}) {
  const { t } = useLocale();
  const large = columns === 5;
  const menu = columns === 8;
  const [pets, setPets] = useState(() => effectivePets());
  useLayoutEffect(
    () => subscribePets(() => setPets(effectivePets())),
    [],
  );
  return (
    <div
      role="radiogroup"
      aria-label={t("mono.settings.mascot")}
      className={
        menu
          ? "grid grid-cols-8 gap-1"
          : `grid gap-0.5 px-1 ${large ? "grid-cols-5 gap-1" : "grid-cols-10"}`
      }
    >
      {pets.map(({ name }) => {
        const selected = name === current;
        return (
          <button
            key={name}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={name}
            title={name.charAt(0).toUpperCase() + name.slice(1)}
            onClick={() => onPick(name)}
            className={
              menu
                ? `flex aspect-square items-center justify-center rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                    selected
                      ? "bg-accent/20 ring-1 ring-inset ring-accent"
                      : "hover:bg-content/6"
                  }`
                : `grid min-w-0 place-items-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                    large ? "h-12 rounded-lg" : "h-8 rounded-md"
                  } ${
                    selected
                      ? "bg-selection ring-1 ring-content/20"
                      : "hover:bg-content/6"
                  }`
            }
          >
            <ProjectMascot
              project={current}
              name={name}
              color={color}
              className={menu ? "h-[15px] w-5 shrink-0" : large ? "size-8" : "size-6"}
            />
          </button>
        );
      })}
    </div>
  );
}

/** Nine presets and the project's custom picker, aligned with the mascots. */
export function ColorPicker({
  current,
  onPick,
  inline = false,
  columns = 10,
  menu = false,
}: {
  current: string;
  onPick: (color: string) => void;
  /** Opens the custom picker in place, for use inside another popover. */
  inline?: boolean;
  /** Five lays them out as larger swatches, under the larger mascots. */
  columns?: 5 | 10;
  /** A single 18px row spanning the popover instead of a grid. */
  menu?: boolean;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLDivElement>(null);
  const presetIndex = MONO_COLORS.findIndex((color) => color === current);
  return (
    <div ref={anchor} role="group" aria-label={t("settings.appearance.color_group.title")}>
      <ColorSwatchRow
        className={
          menu
            ? "flex items-center justify-between gap-1"
            : `grid place-items-center px-1 ${
                columns === 5 ? "grid-cols-5 gap-y-2" : "grid-cols-10 gap-0.5"
              }`
        }
        size={menu ? "menu" : columns === 5 ? "lg" : "sm"}
        colors={MONO_COLORS}
        labels={[
          t("settings.accent.blue"),
          t("settings.accent.coral"),
          t("settings.accent.yellow"),
          t("settings.accent.green"),
          t("settings.accent.pink"),
          t("settings.accent.purple"),
          t("settings.accent.teal"),
          t("settings.accent.orange"),
          t("settings.accent.indigo"),
        ]}
        colorIndex={presetIndex >= 0 ? presetIndex : undefined}
        customColor={presetIndex < 0 ? current : undefined}
        customPickerOpen={open}
        onPickIndex={(index) => {
          setOpen(false);
          onPick(MONO_COLORS[index]);
        }}
        onToggleCustom={() => setOpen((value) => !value)}
      />
      {open && inline ? (
        <div className="px-1 pt-2">
          <ColorPickerPopover value={normalizeHex(current)} onChange={onPick} />
        </div>
      ) : <Popover
          open={open}
          anchor={anchor}
          side="bottom"
          align="end"
          width={248}
          onDismiss={() => setOpen(false)}
          className="px-2 pb-2"
        >
          <ColorPickerPopover value={normalizeHex(current)} onChange={onPick} />
        </Popover>}
    </div>
  );
}
