import { useLocale } from "../../../shared/lib/locale";
import { HARNESS_TITLE } from "../../sessions/model/session";
import type { ModelSetting } from "../../sessions/model/models";
import type { OrchestrationChoice } from "../model/orchestrationPlan";
import { HarnessIcon } from "../../sessions/ui/HarnessIcon";
import { Check, ChevronRight } from "../../../shared/ui/icons";

/** Filtered model listbox inside the assignment picker. */
export function AssignmentModelList({
  matches,
  selected,
  active,
  inEffort,
  listRef,
  effortForChoice,
  onActiveRow,
  onHover,
  onPick,
}: {
  matches: OrchestrationChoice[];
  selected: OrchestrationChoice | undefined;
  active: number;
  inEffort: boolean;
  listRef: (element: HTMLDivElement | null) => void;
  effortForChoice(choice: OrchestrationChoice): ModelSetting | undefined;
  onActiveRow(element: HTMLButtonElement | null): void;
  onHover(choice: OrchestrationChoice, index: number): void;
  onPick(choice: OrchestrationChoice, index: number): void;
}) {
  const { t } = useLocale();
  return (
    <div
      ref={listRef}
      role="listbox"
      aria-label={t("orch.assign_list")}
      className="min-h-0 flex-1 overflow-y-auto overscroll-none p-1"
    >
      {matches.map((choice, index) => (
        <button
          key={`${choice.harness}:${choice.model}`}
          ref={index === active ? onActiveRow : undefined}
          type="button"
          role="option"
          aria-selected={choice === selected}
          aria-haspopup={
            effortForChoice(choice)?.options.length ? "menu" : undefined
          }
          aria-expanded={index === active && inEffort}
          onMouseDown={(event) => event.preventDefault()}
          onMouseEnter={() => onHover(choice, index)}
          onClick={() => onPick(choice, index)}
          className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left ${
            index === active ? "bg-selection" : ""
          }`}
        >
          <HarnessIcon harness={choice.harness} className="size-4 shrink-0" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] leading-tight text-content">
              {choice.name}
            </span>
            <span className="mt-0.5 block truncate text-[11px] leading-tight text-content/45">
              {HARNESS_TITLE[choice.harness]}
            </span>
          </span>
          {choice === selected && (
            <Check
              className="size-3.5 shrink-0 text-content/55"
              strokeWidth={2}
              aria-hidden
            />
          )}
          {effortForChoice(choice)?.options.length ? (
            <ChevronRight
              className="size-3.5 shrink-0 text-content/40"
              strokeWidth={1.75}
              aria-hidden
            />
          ) : null}
        </button>
      ))}
      {!matches.length && (
        <p className="px-2 py-3 text-[12px] text-content/45">
          {t("model.empty_search")}
        </p>
      )}
    </div>
  );
}
