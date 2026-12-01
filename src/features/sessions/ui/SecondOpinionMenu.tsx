import { Check, ChevronRight } from "../../../shared/ui/icons";
import {
  useEffect,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type RefObject,
} from "react";
import { useLockOverscroll } from "../../../shared/hooks/useLockOverscroll";
import { LAYER } from "../../../shared/lib/layers";
import { useLocale } from "../../../shared/lib/locale";
import { Popover } from "../../../shared/ui/Popover";
import { HARNESS_TITLE } from "../model/session";
import { modelEffortSetting } from "../model/models";
import type { SecondOpinionPickerState } from "./SecondOpinionPicker";
import { SecondOpinionProviderMenu } from "./SecondOpinionProviderMenu";

const SUBMENU_WIDTH = 240;
const SUBMENU_MAX_HEIGHT = 288;
const EFFORT_MENU_WIDTH = 200;
/** The flyout tucks under the parent menu's edge rather than floating free. */
const SUBMENU_OVERLAP = -4;
/** Neither menu is inside the other, so a click in one is not a click away. */
const SELF = "[data-provider-target]";

export function SecondOpinionMenu({
  picker,
  anchor,
  dismiss,
}: {
  picker: SecondOpinionPickerState;
  anchor: RefObject<HTMLButtonElement | null>;
  dismiss: (restoreFocus: boolean) => void;
}) {
  const {
    open,
    targets,
    models,
    preferred,
    active,
    setActive,
    modelActive,
    setModelActive,
    effortActive,
    setEffortActive,
    menuLevel,
    setMenuLevel,
    activeHarness,
    activeModel,
    activeEffort,
    selectedEffortValue,
    pick,
    openModels,
    openEffortOrPick,
  } = picker;
  const { t } = useLocale();
  const [activeRow, setActiveRow] = useState<HTMLButtonElement | null>(null);
  const [activeModelRow, setActiveModelRow] =
    useState<HTMLButtonElement | null>(null);
  const lockOverscroll = useLockOverscroll<HTMLDivElement>();

  useEffect(() => {
    activeModelRow?.scrollIntoView({ block: "nearest" });
  }, [activeModelRow]);

  const moveHarness = (dir: 1 | -1) => {
    if (targets.length === 0) return;
    setMenuLevel("providers");
    setActive((index) => (index + dir + targets.length) % targets.length);
  };

  const moveModel = (dir: 1 | -1) => {
    if (models.length === 0) return;
    setModelActive((index) => (index + dir + models.length) % models.length);
  };

  const moveEffort = (dir: 1 | -1) => {
    if (!activeEffort?.options.length) return;
    setEffortActive(
      (index) =>
        (index + dir + activeEffort.options.length) %
        activeEffort.options.length,
    );
  };

  const onMenuKey = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (menuLevel === "effort") moveEffort(1);
      else if (menuLevel === "models") moveModel(1);
      else moveHarness(1);
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (menuLevel === "effort") moveEffort(-1);
      else if (menuLevel === "models") moveModel(-1);
      else moveHarness(-1);
      return;
    }
    if (event.key === "ArrowRight") {
      event.preventDefault();
      if (menuLevel === "providers") openModels();
      else if (menuLevel === "models" && activeEffort?.options.length)
        setMenuLevel("effort");
      return;
    }
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      setMenuLevel(menuLevel === "effort" ? "models" : "providers");
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      if (!activeHarness) return;
      if (menuLevel === "effort") {
        const option = activeEffort?.options[effortActive];
        if (activeModel && option) pick(activeModel, option.value);
        return;
      }
      if (menuLevel === "models") {
        if (activeModel) openEffortOrPick(activeModel);
        return;
      }
      openModels();
    }
  };

  const showSubmenu =
    open &&
    menuLevel !== "providers" &&
    activeRow != null &&
    activeRow.dataset.providerIndex === String(active) &&
    activeHarness != null &&
    models.length > 0;
  const showEffort =
    showSubmenu &&
    menuLevel === "effort" &&
    activeModelRow != null &&
    activeModelRow.dataset.modelIndex === String(modelActive) &&
    activeModel != null &&
    activeEffort != null &&
    activeEffort.options.length > 0;

  return (
    <>
      <SecondOpinionProviderMenu
        picker={picker}
        anchor={anchor}
        dismiss={dismiss}
        showSubmenu={showSubmenu}
        onMenuKey={onMenuKey}
        setActiveRow={setActiveRow}
      />
      <Popover
        open={showSubmenu}
        // Remounting per row re-measures the flyout against that row.
        key={active}
        ref={lockOverscroll}
        anchor={activeRow}
        side="right"
        gap={SUBMENU_OVERLAP}
        width={SUBMENU_WIDTH}
        maxHeight={SUBMENU_MAX_HEIGHT}
        layer={LAYER.submenu}
        role="menu"
        aria-label={t("second.models_aria", {
          name: HARNESS_TITLE[activeHarness],
        })}
        ignore={SELF}
        onMouseEnter={() =>
          setMenuLevel((level) =>
            level === "providers" ? "models" : level,
          )
        }
        data-provider-target
        className="overflow-y-auto overscroll-none p-1"
      >
        {models.map((model, index) => {
          const highlighted = index === modelActive;
          return (
            <button
              key={model.id}
              ref={highlighted ? setActiveModelRow : undefined}
              data-model-index={index}
              type="button"
              role="menuitem"
              aria-haspopup={
                modelEffortSetting(model)?.options.length ? "menu" : undefined
              }
              aria-expanded={highlighted && showEffort}
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => {
                setModelActive(index);
                setMenuLevel(
                  modelEffortSetting(model)?.options.length
                    ? "effort"
                    : "models",
                );
              }}
              onClick={() => {
                setModelActive(index);
                openEffortOrPick(model);
              }}
              className={`flex h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-[13px] leading-none ${
                highlighted
                  ? "bg-selection text-content"
                  : "text-content hover:bg-content/5"
              }`}
            >
              <span className="min-w-0 flex-1 truncate">{model.name}</span>
              {model.id === preferred ? (
                <Check aria-hidden
                  className="size-3 shrink-0 text-content/45"
                  strokeWidth={2}
                />
              ) : null}
              {modelEffortSetting(model)?.options.length ? (
                <ChevronRight aria-hidden
                  className="size-3.5 shrink-0 text-content/40"
                  strokeWidth={1.75}
                />
              ) : null}
            </button>
          );
        })}
      </Popover>
      <Popover
        open={showEffort && activeEffort != null}
        key={`${activeModel.id}:effort`}
        anchor={activeModelRow}
        side="right"
        gap={SUBMENU_OVERLAP}
        width={EFFORT_MENU_WIDTH}
        layer={LAYER.submenu + 1}
        role="menu"
        aria-label={t("second.effort_aria", { name: activeModel.name })}
        ignore={SELF}
        onMouseEnter={() => setMenuLevel("effort")}
        data-provider-target
        className="p-1 font-sans"
      >
        {activeEffort
          ? activeEffort.options.map((option, index) => {
              const highlighted = index === effortActive;
              const selected = option.value === selectedEffortValue;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="menuitemradio"
                  aria-checked={selected}
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => setEffortActive(index)}
                  onClick={() => pick(activeModel, option.value)}
                  className={`flex h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-[13px] text-content ${
                    highlighted ? "bg-selection" : "hover:bg-content/5"
                  }`}
                >
                  <span className="min-w-0 flex-1 truncate">
                    {option.label}
                  </span>
                  {selected ? (
                    <Check aria-hidden
                      className="size-3.5 shrink-0 text-content/50"
                      strokeWidth={2}
                    />
                  ) : null}
                </button>
              );
            })
          : null}
      </Popover>
    </>
  );
}
