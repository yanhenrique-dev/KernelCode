import { useLocale } from "../../../shared/lib/locale";
import { LAYER } from "../../../shared/lib/layers";
import type { ModelSetting } from "../../sessions/model/models";
import type { OrchestrationChoice } from "../model/orchestrationPlan";
import { Popover } from "../../../shared/ui/Popover";
import { Check } from "../../../shared/ui/icons";

/** Flyout listing the reasoning-effort choices of the highlighted model. */
export function AssignmentEffortMenu({
  open,
  anchor,
  choice,
  effort,
  active,
  selectedValue,
  onHover,
  onPick,
  onEnter,
}: {
  open: boolean;
  anchor: HTMLButtonElement | null;
  choice: OrchestrationChoice | null;
  effort: ModelSetting | undefined;
  active: number;
  selectedValue?: string;
  onHover(index: number): void;
  onPick(option: ModelSetting["options"][number]): void;
  onEnter(): void;
}) {
  const { t } = useLocale();
  return (
    <Popover
      open={open}
      anchor={anchor}
      side="right"
      gap={-4}
      width={200}
      layer={LAYER.submenu}
      role="menu"
      aria-label={
        choice ? t("second.effort_aria", { name: choice.name }) : undefined
      }
      ignore="[data-assignment-model-target]"
      onMouseEnter={onEnter}
      data-assignment-model-target
      className="p-1 font-sans"
    >
      {choice && effort
        ? effort.options.map((option, index) => {
            const highlighted = index === active;
            const selectedOption = option.value === selectedValue;
            return (
              <button
                key={option.value}
                type="button"
                role="menuitemradio"
                aria-checked={selectedOption}
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => onHover(index)}
                onClick={() => onPick(option)}
                className={`flex h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-[13px] text-content ${
                  highlighted ? "bg-selection" : "hover:bg-content/5"
                }`}
              >
                <span className="min-w-0 flex-1 truncate">{option.label}</span>
                {selectedOption ? (
                  <Check
                    className="size-3.5 shrink-0 text-content/50"
                    strokeWidth={2}
                    aria-hidden
                  />
                ) : null}
              </button>
            );
          })
        : null}
    </Popover>
  );
}
