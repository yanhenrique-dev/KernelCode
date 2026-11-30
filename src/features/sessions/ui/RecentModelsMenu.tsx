import { useState, type RefObject } from "react";
import { useLocale } from "../../../shared/lib/locale";
import { Check } from "../../../shared/ui/icons";
import { Popover } from "../../../shared/ui/Popover";
import { SlidingMenuHighlight } from "../../../shared/ui/SlidingMenuHighlight";
import { useMenuPointerIntent } from "../../../shared/hooks/useMenuPointerIntent";
import { harnessUnavailableHint } from "../../../integrations/harness/core/availability";
import type { AgentModel } from "../model/models";
import { HARNESS_TITLE } from "../model/session";
import { HarnessIcon } from "./HarnessIcon";
import type { ModelSource } from "./modelSource";
import {
  MODEL_PICKER_MENU_WIDTH,
  type RecentMenu,
} from "./modelPickerTypes";

export function RecentModelsMenu({
  anchor,
  side,
  menu,
  active,
  onActive,
  menuId,
  currentId,
  source,
  onPick,
  onDismiss,
  onClose,
}: {
  anchor: RefObject<HTMLButtonElement | null>;
  side: "top" | "bottom";
  menu: RecentMenu | null;
  active: number;
  onActive: (index: number) => void;
  menuId: string;
  currentId: string;
  source: ModelSource;
  onPick: (model: AgentModel) => void;
  onDismiss: () => void;
  onClose?: () => void;
}) {
  const { t } = useLocale();
  const [list, setList] = useState<HTMLDivElement | null>(null);
  const intent = useMenuPointerIntent(list, onActive);
  const item = menu?.models[active];
  const highlightKey =
    item && source.available(item.harness) ? String(active) : null;

  return (
    <Popover
      open={menu != null}
      anchor={anchor}
      side={side}
      width={MODEL_PICKER_MENU_WIDTH}
      autoFocus
      onDismiss={(reason) => {
        onDismiss();
        // Escape returns focus to the composer; clicking away keeps focus
        // wherever the user clicked.
        if (reason === "escape") onClose?.();
      }}
      role="menu"
      aria-label={t("model.menu.recent")}
      aria-activedescendant={`${menuId}-${active}`}
      tabIndex={-1}
      onContextMenu={(event) => event.preventDefault()}
      data-model-picker
      className="p-1 font-sans"
    >
      {menu ? (
        <div ref={setList} className="relative isolate" {...intent}>
          <SlidingMenuHighlight activeKey={highlightKey} container={list} />
          {menu.models.map((model, index) => {
            const selected = model.id === currentId;
            const highlighted = index === active;
            const disabled = !source.available(model.harness);
            return (
              <button
                key={model.id}
                id={`${menuId}-${index}`}
                data-menu-row={disabled ? undefined : index}
                data-menu-highlight={
                  highlighted && !disabled ? "" : undefined
                }
                type="button"
                role="menuitemradio"
                aria-checked={selected}
                disabled={disabled}
                title={
                  disabled
                    ? harnessUnavailableHint(model.harness, t)
                    : undefined
                }
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => onPick(model)}
                className={`relative z-10 flex h-10 w-full items-center gap-2 rounded-lg px-2 text-left disabled:cursor-not-allowed ${
                  disabled ? "text-content/30" : "text-content"
                }`}
              >
                <HarnessIcon
                  harness={model.harness}
                  className="size-4 shrink-0"
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] leading-4">
                    {model.name}
                  </span>
                  <span className="block truncate text-[11px] leading-4 text-content/45">
                    {HARNESS_TITLE[model.harness]}
                    {model.provider ? ` · ${model.provider.name}` : ""}
                  </span>
                </span>
                {selected ? (
                  <Check
                    aria-hidden
                    className="size-3.5 shrink-0 text-content/55"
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
