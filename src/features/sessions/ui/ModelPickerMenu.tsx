import {
  useState,
  type ComponentProps,
  type Dispatch,
  type KeyboardEvent as ReactKeyboardEvent,
  type RefObject,
  type SetStateAction,
} from "react";
import { useLocale } from "../../../shared/lib/locale";
import { ChevronRight } from "../../../shared/ui/icons";
import { Popover } from "../../../shared/ui/Popover";
import { SlidingMenuHighlight } from "../../../shared/ui/SlidingMenuHighlight";
import { useMenuPointerIntent } from "../../../shared/hooks/useMenuPointerIntent";
import type { AgentModel, ModelSetting } from "../model/models";
import { HarnessIcon } from "./HarnessIcon";
import {
  settingLabel,
  settingValue,
  settingValueLabel,
} from "./modelSettingLabels";
import {
  MODEL_PICKER_MENU_WIDTH,
  type MenuEntry,
  type Submenu,
} from "./modelPickerTypes";
import { ModelSettingSubmenu } from "./ModelSettingSubmenu";
import { ModelFlyout, focusSearchOnType } from "./ModelFlyout";
import type { ModelSection } from "./modelSections";

const SELF = "[data-model-picker]";

type FlyoutProps = Omit<ComponentProps<typeof ModelFlyout>, "autoFocusSearch">;

export function ModelPickerFlyout(props: FlyoutProps) {
  return <ModelFlyout {...props} autoFocusSearch />;
}

type Props = {
  anchor: RefObject<HTMLButtonElement | null>;
  side: "top" | "bottom";
  current: AgentModel;
  entries: readonly MenuEntry[];
  active: number;
  onActive: (index: number) => void;
  submenu: Submenu | null;
  onSubmenu: (submenu: Submenu | null) => void;
  showEntrySubmenu: (entry: MenuEntry) => void;
  moveEntry: (direction: 1 | -1) => void;
  values: Record<string, string>;
  setSetting: (setting: ModelSetting, value: string) => void;
  pickSetting: (setting: ModelSetting, value: string) => void;
  activeSetting: number;
  setActiveSetting: Dispatch<SetStateAction<number>>;
  activeModel: number;
  moveCursor: (index: number, byKeyboard: boolean) => void;
  moveModelCursor: (rows: AgentModel[], direction: 1 | -1) => void;
  pickModel: (model: AgentModel) => void;
  query: string;
  setQuery: (query: string) => void;
  searchRef: RefObject<HTMLInputElement | null>;
  cursorRef: RefObject<HTMLButtonElement | null>;
  sections: ModelSection[];
  isExpanded: (id: string) => boolean;
  expandedRows: AgentModel[];
  favorites: string[];
  onToggleSection: (id: string) => void;
  onToggleFavorite: (id: string) => void;
  allExpanded: boolean;
  onToggleAll: () => void;
  onDismiss: () => void;
};

export function ModelPickerMenu({
  anchor,
  side,
  current,
  entries,
  active,
  onActive,
  submenu,
  onSubmenu,
  showEntrySubmenu,
  moveEntry,
  values,
  setSetting,
  pickSetting,
  activeSetting,
  setActiveSetting,
  activeModel,
  moveCursor,
  moveModelCursor,
  pickModel,
  query,
  setQuery,
  searchRef,
  cursorRef,
  sections,
  isExpanded,
  expandedRows,
  favorites,
  onToggleSection,
  onToggleFavorite,
  allExpanded,
  onToggleAll,
  onDismiss,
}: Props) {
  const { t } = useLocale();
  const [settingsList, setSettingsList] = useState<HTMLDivElement | null>(null);
  const [activeRow, setActiveRow] = useState<HTMLButtonElement | null>(null);

  const settingsIntent = useMenuPointerIntent(settingsList, (index) => {
    onActive(index);
    const entry = entries[index];
    if (entry) showEntrySubmenu(entry);
  });
  const showSubmenu =
    submenu != null &&
    activeRow != null &&
    activeRow.dataset.modelControlIndex === String(active);

  const onMenuKey = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.target instanceof HTMLInputElement) return;
    if (submenu?.kind === "models" && focusSearchOnType(event, searchRef)) {
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (submenu?.kind === "models") {
        moveModelCursor(expandedRows, 1);
      } else if (submenu?.kind === "setting") {
        setActiveSetting((index) =>
          Math.min(submenu.setting.options.length - 1, index + 1),
        );
      } else {
        moveEntry(1);
      }
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (submenu?.kind === "models") {
        moveModelCursor(expandedRows, -1);
      } else if (submenu?.kind === "setting") {
        setActiveSetting((index) => Math.max(0, index - 1));
      } else {
        moveEntry(-1);
      }
      return;
    }
    if (event.key === "ArrowRight") {
      event.preventDefault();
      const entry = entries[active];
      if (entry) showEntrySubmenu(entry);
      return;
    }
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      onSubmenu(null);
      return;
    }
    if (event.key !== "Enter") return;
    event.preventDefault();
    if (submenu?.kind === "models") {
      const item = expandedRows[activeModel];
      if (item) pickModel(item);
      return;
    }
    if (submenu?.kind === "setting") {
      const option = submenu.setting.options[activeSetting];
      if (option) pickSetting(submenu.setting, option.value);
      return;
    }
    const entry = entries[active];
    if (!entry) return;
    if (entry.kind === "model" || entry.setting.kind === "select") {
      showEntrySubmenu(entry);
      return;
    }
    const value = settingValue(entry.setting, values);
    setSetting(entry.setting, value === "true" ? "false" : "true");
  };

  return (
    <>
      <Popover
        anchor={anchor}
        side={side}
        width={MODEL_PICKER_MENU_WIDTH}
        autoFocus
        dismissOnEscape={false}
        ignore={SELF}
        onDismiss={onDismiss}
        role="menu"
        aria-label={t("model.menu.settings")}
        tabIndex={-1}
        onKeyDown={onMenuKey}
        data-model-picker
        className="p-1 font-sans"
      >
        <div ref={setSettingsList} className="relative isolate" {...settingsIntent}>
          <SlidingMenuHighlight
            activeKey={active >= 0 ? String(active) : null}
            container={settingsList}
          />
          {entries.map((entry, index) => {
            const highlighted = index === active;
            if (entry.kind === "model") {
              return (
                <button
                  key="model"
                  ref={highlighted ? setActiveRow : undefined}
                  data-menu-row={index}
                  data-menu-highlight={highlighted ? "" : undefined}
                  data-model-control-index={index}
                  type="button"
                  role="menuitem"
                  aria-haspopup="menu"
                  aria-expanded={highlighted && showSubmenu}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => showEntrySubmenu(entry)}
                  className="relative z-10 flex h-9 w-full items-center gap-2 rounded-lg px-2 text-left text-[13px] text-content"
                >
                  <span className="min-w-0 flex-1">{t("model.row.model")}</span>
                  <span className="flex min-w-0 max-w-36 items-center gap-1 text-content/55">
                    <HarnessIcon
                      harness={current.harness}
                      className="size-3.5 shrink-0"
                    />
                    <span className="min-w-0 truncate">{current.name}</span>
                  </span>
                  <ChevronRight
                    aria-hidden
                    className="size-3.5 shrink-0 text-content/45"
                    strokeWidth={1.75}
                  />
                </button>
              );
            }

            const setting = entry.setting;
            const value = settingValue(setting, values);
            const isToggle = setting.kind === "toggle";
            return (
              <button
                key={setting.id}
                ref={highlighted ? setActiveRow : undefined}
                data-menu-row={index}
                data-menu-highlight={highlighted ? "" : undefined}
                data-model-control-index={index}
                type="button"
                role={isToggle ? "menuitemcheckbox" : "menuitem"}
                aria-checked={isToggle ? value === "true" : undefined}
                aria-haspopup={isToggle ? undefined : "menu"}
                aria-expanded={
                  !isToggle && highlighted ? showSubmenu : undefined
                }
                title={setting.description}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  if (isToggle) {
                    setSetting(setting, value === "true" ? "false" : "true");
                  } else {
                    showEntrySubmenu(entry);
                  }
                }}
                className="relative z-10 flex h-9 w-full items-center gap-2 rounded-lg px-2 text-left text-[13px] text-content"
              >
                <span className="min-w-0 flex-1">
                  {settingLabel(setting, t)}
                </span>
                {isToggle ? (
                  <span
                    aria-hidden="true"
                    className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
                      value === "true" ? "bg-accent" : "bg-content/15"
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 size-4 rounded-full bg-content shadow-sm transition-transform ${
                        value === "true"
                          ? "translate-x-4.5"
                          : "translate-x-0.5"
                      }`}
                    />
                  </span>
                ) : (
                  <>
                    <span className="min-w-0 max-w-28 truncate text-content/55">
                      {settingValueLabel(setting, values)}
                    </span>
                    <ChevronRight
                      aria-hidden
                      className="size-3.5 shrink-0 text-content/45"
                      strokeWidth={1.75}
                    />
                  </>
                )}
              </button>
            );
          })}
        </div>
      </Popover>

      <ModelSettingSubmenu
        open={showSubmenu && submenu?.kind === "setting"}
        anchor={activeRow}
        submenu={submenu?.kind === "setting" ? submenu : null}
        values={values}
        active={activeSetting}
        onActive={setActiveSetting}
        onSubmenu={onSubmenu}
        onPick={pickSetting}
      />

      {showSubmenu && submenu?.kind === "models" && activeRow ? (
        <ModelPickerFlyout
          anchor={activeRow}
          harness={current.harness}
          sections={sections}
          isExpanded={isExpanded}
          expandedRows={expandedRows}
          currentId={current.id}
          active={activeModel}
          query={query}
          favorites={favorites}
          values={values}
          searchRef={searchRef}
          onQuery={setQuery}
          onToggleSection={onToggleSection}
          activeRef={cursorRef}
          onMoveCursor={moveCursor}
          onPick={pickModel}
          onToggleFavorite={onToggleFavorite}
          allExpanded={allExpanded}
          onToggleAll={onToggleAll}
        />
      ) : null}
    </>
  );
}
