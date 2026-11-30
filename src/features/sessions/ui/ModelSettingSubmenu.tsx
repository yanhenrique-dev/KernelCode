import { useState } from "react";
import { useLocale } from "../../../shared/lib/locale";
import { Check } from "../../../shared/ui/icons";
import { Popover } from "../../../shared/ui/Popover";
import { SlidingMenuHighlight } from "../../../shared/ui/SlidingMenuHighlight";
import { useMenuPointerIntent } from "../../../shared/hooks/useMenuPointerIntent";
import { LAYER } from "../../../shared/lib/layers";
import type { ModelSetting } from "../model/models";
import { settingLabel, settingValue } from "./modelSettingLabels";
import { SETTING_MENU_WIDTH } from "./ModelSettingControl";
import { SUBMENU_GAP } from "./ModelFlyout";
import type { Submenu } from "./modelPickerTypes";

type SettingSubmenu = Extract<Submenu, { kind: "setting" }>;

export function ModelSettingSubmenu({
  open,
  anchor,
  submenu,
  values,
  active,
  onActive,
  onSubmenu,
  onPick,
}: {
  open: boolean;
  anchor: HTMLButtonElement | null;
  submenu: SettingSubmenu | null;
  values: Record<string, string>;
  active: number;
  onActive: (index: number) => void;
  onSubmenu: (submenu: Submenu | null) => void;
  onPick: (setting: ModelSetting, value: string) => void;
}) {
  const { t } = useLocale();
  const [list, setList] = useState<HTMLDivElement | null>(null);
  const intent = useMenuPointerIntent(list, onActive);
  const value = submenu ? settingValue(submenu.setting, values) : undefined;

  return (
    <Popover
      open={open}
      anchor={anchor}
      side="right"
      gap={SUBMENU_GAP}
      width={SETTING_MENU_WIDTH}
      layer={LAYER.submenu}
      role="menu"
      aria-label={
        submenu ? settingLabel(submenu.setting, t) : undefined
      }
      onMouseEnter={() => submenu && onSubmenu(submenu)}
      data-model-picker
      className="p-1 font-sans"
    >
      {submenu ? (
        <div
          key={submenu.setting.id}
          ref={setList}
          className="relative isolate"
          {...intent}
        >
          <SlidingMenuHighlight
            activeKey={active >= 0 ? String(active) : null}
            container={list}
          />
          {submenu.setting.options.map((option, index) => {
            const selected = option.value === value;
            const highlighted = index === active;
            return (
              <button
                key={option.value}
                type="button"
                role="menuitemradio"
                aria-checked={selected}
                data-menu-row={index}
                data-menu-highlight={highlighted ? "" : undefined}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => onPick(submenu.setting, option.value)}
                className="relative z-10 flex h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-[13px] text-content"
              >
                <span className="min-w-0 flex-1 truncate">{option.label}</span>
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
      ) : null}
    </Popover>
  );
}
