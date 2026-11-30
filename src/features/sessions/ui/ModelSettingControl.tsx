import { Fragment, useId, useRef, useState } from "react";
import { useLocale } from "../../../shared/lib/locale";
import { Check, ChevronDown, Gauge, Zap } from "../../../shared/ui/icons";
import { Popover } from "../../../shared/ui/Popover";
import { SlidingMenuHighlight } from "../../../shared/ui/SlidingMenuHighlight";
import { useMenuPointerIntent } from "../../../shared/hooks/useMenuPointerIntent";
import { isEffortSettingId, type ModelSetting } from "../model/models";
import {
  settingLabel,
  settingValue,
  settingValueLabel,
} from "./modelSettingLabels";

export const SETTING_MENU_WIDTH = 210;

export type Variant = "pill" | "plain" | "text";

export function isEffortSetting(setting: ModelSetting): boolean {
  return isEffortSettingId(setting.id);
}

export function effortTone(
  setting: ModelSetting,
  value: string,
): "ultra" | "max" | undefined {
  if (!isEffortSetting(setting)) return undefined;
  const normalized = value.toLowerCase();
  return normalized === "ultra"
    ? "ultra"
    : normalized === "max"
      ? "max"
      : undefined;
}

/** Trigger classes for a text-only control: a label that brightens on hover. */
export function textControlClass(open: boolean, extra = ""): string {
  return `flex h-6.5 min-w-0 items-center rounded-md px-1.5 text-[12px] transition-colors ${extra} ${
    open
      ? "bg-content/8 text-content"
      : "text-content/55 hover:bg-content/8 hover:text-content"
  }`;
}

/** Trigger classes for a setting control in each look. */
export function controlClass(variant: Variant, open = false): string {
  if (variant === "text") return textControlClass(open, "max-w-28 gap-1.5");
  return variant === "plain"
    ? `-mx-1.5 flex h-7 min-w-0 max-w-full items-center gap-2 rounded-md px-1.5 text-[12px] text-content/85 ${
        open ? "bg-content/8" : "hover:bg-content/6"
      }`
    : `flex h-6.5 max-w-28 items-center gap-1 rounded-md px-1.5 ${
        open
          ? "bg-toolbar-control text-content"
          : "bg-toolbar-control text-content hover:bg-toolbar-control-hover"
      }`;
}

export function SelectPill({
  setting,
  values,
  variant = "pill",
  side = "top",
  labelClassName = "",
  onSettingsChange,
  onClose,
  additionalSettings,
}: {
  setting: ModelSetting;
  values: Record<string, string>;
  variant?: Variant;
  side?: "top" | "bottom";
  /** Applies only beside an icon, so a hidden label never leaves a blank. */
  labelClassName?: string;
  onSettingsChange: (settings: Record<string, string>) => void;
  onClose?: () => void;
  additionalSettings?: ModelSetting[];
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const button = useRef<HTMLButtonElement>(null);
  const [menuList, setMenuList] = useState<HTMLDivElement | null>(null);
  const menuId = useId();
  const { t } = useLocale();
  const activeRowKey = active >= 0 ? String(active) : null;

  const value = settingValue(setting, values);
  const valueLabel = settingValueLabel(setting, values);
  const tone = effortTone(setting, value);
  const label = settingLabel(setting, t);
  const iconic = isEffortSetting(setting) || setting.id === "serviceTier";
  const menuSettings = [setting, ...(additionalSettings ?? [])];
  const grouped = menuSettings.length > 1;
  const menuOptions = menuSettings.flatMap((menuSetting) =>
    menuSetting.options.map((option) => ({ setting: menuSetting, option })),
  );
  // Index the flat menu once instead of re-scanning it for every option row.
  const optionIndexes = new Map<string, number>();
  menuOptions.forEach((item, index) => {
    optionIndexes.set(`${item.setting.id}\0${item.option.value}`, index);
  });
  const menuLabels = menuSettings.map((item) => settingLabel(item, t));
  const menuLabel =
    menuLabels.length <= 1
      ? (menuLabels[0] ?? "")
      : menuLabels.length === 2
        ? t("model.menu.join_two", {
            a: menuLabels[0],
            b: menuLabels[1],
          })
        : t("model.menu.join_many", {
            list: menuLabels.slice(0, -1).join(", "),
            last: menuLabels[menuLabels.length - 1],
          });
  const dismiss = (restoreFocus: boolean) => {
    setOpen(false);
    if (restoreFocus) onClose?.();
  };
  const openPicker = () => {
    const selectedIndex = optionIndexes.get(`${setting.id}\0${value}`) ?? -1;
    setActive(selectedIndex >= 0 ? selectedIndex : 0);
    setOpen(true);
  };
  const pick = (pickedSetting: ModelSetting, optionValue: string) => {
    onSettingsChange({ ...values, [pickedSetting.id]: optionValue });
    dismiss(true);
  };
  const menuIntent = useMenuPointerIntent(menuList, setActive);

  return (
    <>
      <button
        ref={button}
        type="button"
        title={`${label}: ${valueLabel}`}
        aria-label={`${label}: ${valueLabel}`}
        aria-expanded={open}
        aria-haspopup="menu"
        data-model-control
        data-effort-tone={tone}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => (open ? dismiss(true) : openPicker())}
        className={`${controlClass(variant, open)}${
          tone ? " codex-effort-flux" : ""
        }`}
      >
        {isEffortSetting(setting) ? (
          <Gauge aria-hidden className="size-3.5 shrink-0" strokeWidth={1.75} />
        ) : setting.id === "serviceTier" ? (
          <Zap aria-hidden className="size-3.5 shrink-0" strokeWidth={1.75} />
        ) : null}
        <span
          className={`min-w-0 truncate ${variant === "pill" ? "text-[11px]" : ""} ${iconic ? labelClassName : ""}`}
        >
          {valueLabel}
        </span>
        {variant === "text" ? null : (
          <ChevronDown
            aria-hidden
            className={`size-3 shrink-0 text-content/50 transition-transform duration-150 motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
            strokeWidth={1.75}
          />
        )}
      </button>

      <Popover
        open={open}
        anchor={button}
        side={side}
        width={SETTING_MENU_WIDTH}
        autoFocus
        onDismiss={(reason) => dismiss(reason === "escape")}
        role="menu"
        aria-label={menuLabel}
        aria-activedescendant={`${menuId}-${active}`}
        tabIndex={-1}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            const direction = event.key === "ArrowDown" ? 1 : -1;
            setActive(
              (index) =>
                (index + direction + menuOptions.length) % menuOptions.length,
            );
            return;
          }
          if (event.key !== "Enter" && event.key !== " ") return;
          event.preventDefault();
          const item = menuOptions[active];
          if (item) pick(item.setting, item.option.value);
        }}
        data-model-control
        className="p-1 font-sans"
      >
        <div ref={setMenuList} className="relative isolate" {...menuIntent}>
          <SlidingMenuHighlight activeKey={activeRowKey} container={menuList} />
          {menuSettings.map((menuSetting, groupIndex) => (
            <Fragment key={menuSetting.id}>
              {groupIndex > 0 ? (
                <div role="separator" className="my-1 h-px bg-content/10" />
              ) : null}
              <div
                role={grouped ? "group" : undefined}
                aria-label={grouped ? settingLabel(menuSetting, t) : undefined}
              >
                {grouped ? (
                  <div className="px-2.5 pb-1 pt-1 text-[10px] font-medium uppercase tracking-wide text-content/40">
                    {settingLabel(menuSetting, t)}
                  </div>
                ) : null}
                {menuSetting.options.map((option) => {
                  const index =
                    optionIndexes.get(`${menuSetting.id}\0${option.value}`) ??
                    -1;
                  const selected =
                    option.value === settingValue(menuSetting, values);
                  const highlighted = index === active;
                  return (
                    <button
                      key={option.value}
                      id={`${menuId}-${index}`}
                      type="button"
                      role="menuitemradio"
                      aria-checked={selected}
                      data-menu-row={index}
                      data-menu-highlight={highlighted ? "" : undefined}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => pick(menuSetting, option.value)}
                      className="relative z-10 flex h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-[13px] text-content"
                    >
                      <span className="min-w-0 flex-1 truncate">
                        {option.label}
                      </span>
                      {selected ? (
                        <Check
                          aria-hidden
                          className="size-3.5 shrink-0 text-content/50"
                          strokeWidth={2}
                        />
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </Fragment>
          ))}
        </div>
      </Popover>
    </>
  );
}
