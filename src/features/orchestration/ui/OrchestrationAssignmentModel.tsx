import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { HARNESS_TITLE } from "../../sessions/model/session";
import { useLocale } from "../../../shared/lib/locale";
import type {
  OrchestrationChoice,
  ProposedTask,
} from "../model/orchestrationPlan";
import { useLockOverscroll } from "../../../shared/hooks/useLockOverscroll";
import {
  findModel,
  mergeModelSettings,
  modelEffortLabel,
  modelEffortSetting,
} from "../../sessions/model/models";
import { HarnessIcon } from "../../sessions/ui/HarnessIcon";
import { Popover } from "../../../shared/ui/Popover";
import { ChevronDown, Search } from "../../../shared/ui/icons";
import { AssignmentEffortMenu } from "./OrchestrationAssignmentEffortMenu";
import { AssignmentModelList } from "./OrchestrationAssignmentModelList";

export function AssignmentModel({
  task,
  choices,
  onChange,
}: {
  task: ProposedTask;
  choices: OrchestrationChoice[];
  onChange(
    choice: OrchestrationChoice,
    modelSettings: Record<string, string>,
  ): void;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [effortActive, setEffortActive] = useState(0);
  const [inEffort, setInEffort] = useState(false);
  const [activeRow, setActiveRow] = useState<HTMLButtonElement | null>(null);
  const anchor = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const listOverscroll = useLockOverscroll<HTMLDivElement>();
  const selected = choices.find(
    (choice) => choice.harness === task.harness && choice.model === task.model,
  );
  const matches = choices.filter((choice) =>
    `${choice.name} ${choice.model} ${HARNESS_TITLE[choice.harness]}`
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  const effortForChoice = (choice: OrchestrationChoice) => {
    const model = findModel(choice.model);
    return model?.harness === choice.harness
      ? modelEffortSetting(model)
      : undefined;
  };
  const activeChoice = matches[active];
  const activeModel = activeChoice ? findModel(activeChoice.model) : undefined;
  const effort = activeChoice ? effortForChoice(activeChoice) : undefined;
  const selectedEffortValue = effort
    ? activeChoice === selected
      ? (task.modelSettings?.[effort.id] ?? effort.value)
      : effort.value
    : undefined;
  const selectedModel = selected ? findModel(selected.model) : undefined;
  const selectedEffortLabel =
    selectedModel && selectedModel.harness === selected?.harness
      ? modelEffortLabel(selectedModel, task.modelSettings)
      : undefined;
  // Two things fought this field for focus. The composer takes focus back
  // unless a picker surface is in the DOM, which `data-model-picker` below
  // now declares; and the popover measures itself with `visibility: hidden`
  // on its first pass, where nothing can be focused. Placement flushes in a
  // layout effect ahead of this one, so focus now for the pass that is
  // already on screen and again next frame, once placement has landed.
  // Re-focusing a focused field is a no-op.
  useEffect(() => {
    if (!open) return;
    search.current?.focus({ preventScroll: true });
    const frame = requestAnimationFrame(() =>
      search.current?.focus({ preventScroll: true }),
    );
    return () => cancelAnimationFrame(frame);
  }, [open]);
  useEffect(() => {
    activeRow?.scrollIntoView({ block: "nearest" });
  }, [activeRow]);
  useEffect(() => {
    if (!effort) {
      setEffortActive(0);
      return;
    }
    const index = effort.options.findIndex(
      (option) => option.value === selectedEffortValue,
    );
    setEffortActive(index >= 0 ? index : 0);
  }, [effort, selectedEffortValue]);
  const pick = (
    choice: OrchestrationChoice,
    modelSettings: Record<string, string>,
  ) => {
    onChange(choice, modelSettings);
    setOpen(false);
    setInEffort(false);
    anchor.current?.focus();
  };
  const settingsFor = (choice: OrchestrationChoice, effortValue?: string) => {
    const model = findModel(choice.model);
    if (!model || model.harness !== choice.harness) return {};
    const setting = modelEffortSetting(model);
    return mergeModelSettings(model, {
      ...(choice === selected ? task.modelSettings : undefined),
      ...(setting && effortValue ? { [setting.id]: effortValue } : {}),
    });
  };
  const openEffortOrPick = (choice: OrchestrationChoice) => {
    const model = findModel(choice.model);
    if (
      model?.harness === choice.harness &&
      modelEffortSetting(model)?.options.length
    ) {
      setInEffort(true);
      return;
    }
    pick(choice, settingsFor(choice));
  };
  // Arrows walk the list from the search field, the way the app's other
  // pickers work. The keys stop here so the transcript underneath does not
  // scroll along with the highlight.
  const onSearchKey = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      event.stopPropagation();
      if (inEffort && effort?.options.length) {
        const direction = event.key === "ArrowDown" ? 1 : -1;
        setEffortActive(
          (index) =>
            (index + direction + effort.options.length) % effort.options.length,
        );
        return;
      }
      if (!matches.length) return;
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((index) =>
        Math.min(matches.length - 1, Math.max(0, index + step)),
      );
      return;
    }
    if (event.key === "ArrowRight") {
      event.preventDefault();
      event.stopPropagation();
      if (effort?.options.length) setInEffort(true);
      return;
    }
    if (event.key === "ArrowLeft" && inEffort) {
      event.preventDefault();
      event.stopPropagation();
      setInEffort(false);
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      event.stopPropagation();
      if (inEffort) {
        const option = effort?.options[effortActive];
        if (activeChoice && option)
          pick(activeChoice, settingsFor(activeChoice, option.value));
        return;
      }
      if (activeChoice) openEffortOrPick(activeChoice);
    }
  };
  return (
    <div className="relative min-w-0">
      <button
        type="button"
        ref={anchor}
        aria-label={t("orch.model_for", { title: task.title })}
        aria-expanded={open}
        onClick={() => {
          setQuery("");
          setActive(selected ? choices.indexOf(selected) : 0);
          setInEffort(false);
          setOpen(!open);
        }}
        className="flex h-7 max-w-full items-center gap-1.5 rounded-md bg-content/5 px-2 text-[11px] text-content/60 hover:bg-content/10 hover:text-content"
      >
        <HarnessIcon harness={task.harness} className="size-3.5 shrink-0" />
        <span className="truncate">
          {selected?.name ?? task.model}
          {selectedEffortLabel ? ` · ${selectedEffortLabel}` : ""} ·{" "}
          {HARNESS_TITLE[task.harness]}
        </span>
        <ChevronDown className="size-3 shrink-0" aria-hidden />
      </button>
      <Popover
        open={open}
        anchor={anchor}
        side="bottom"
        align="start"
        width={260}
        maxHeight={320}
        ignore="[data-assignment-model-target]"
        onDismiss={() => {
          setOpen(false);
          setInEffort(false);
        }}
        data-model-picker
        data-assignment-model-target
        className="flex flex-col overflow-hidden"
      >
        <label className="flex shrink-0 items-center gap-2 border-b border-stroke px-3 py-2.5 text-content/50">
          <Search className="size-3.5 shrink-0" strokeWidth={1.75} aria-hidden />
          <input
            ref={search}
            type="text"
            aria-label={t("orch.assign_search")}
            placeholder={t("orch.assign_search_ph")}
            spellCheck={false}
            autoComplete="off"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
              setInEffort(false);
            }}
            onKeyDown={onSearchKey}
            className="min-w-0 flex-1 bg-transparent text-[13px] text-content outline-none placeholder:text-content/40"
          />
        </label>
        <AssignmentModelList
          matches={matches}
          selected={selected}
          active={active}
          inEffort={inEffort}
          listRef={listOverscroll}
          effortForChoice={effortForChoice}
          onActiveRow={setActiveRow}
          onHover={(choice, index) => {
            setActive(index);
            const model = findModel(choice.model);
            setInEffort(
              model?.harness === choice.harness &&
                !!modelEffortSetting(model)?.options.length,
            );
          }}
          onPick={(choice, index) => {
            setActive(index);
            openEffortOrPick(choice);
          }}
        />
      </Popover>
      <AssignmentEffortMenu
        open={
          open &&
          inEffort &&
          activeRow != null &&
          activeChoice != null &&
          activeModel?.harness === activeChoice.harness &&
          effort != null
        }
        anchor={activeRow}
        choice={activeChoice ?? null}
        effort={effort}
        active={effortActive}
        selectedValue={selectedEffortValue}
        onHover={setEffortActive}
        onPick={(option) => {
          if (activeChoice)
            pick(activeChoice, settingsFor(activeChoice, option.value));
        }}
        onEnter={() => setInEffort(true)}
      />
    </div>
  );
}

