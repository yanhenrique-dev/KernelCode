import { ChevronRight, Plus, Search } from "../../../shared/ui/icons";
import { Popover } from "../../../shared/ui/Popover";
import { useLocale } from "../../../shared/lib/locale";
import { LAYER } from "../../../shared/lib/layers";
import type { AutomationTrigger } from "../model/automations";
import { SectionTitle } from "./AutomationPrimitives";
import {
  TRIGGER_EVENTS,
  triggerName,
  TriggerMark,
  TriggerRow,
} from "./AutomationTriggers";
import type { AutomationTriggerPicker } from "./useAutomationTriggerPicker";

export function AutomationTriggerSection({
  triggers,
  cwd,
  picker,
}: {
  triggers: AutomationTrigger[];
  cwd: string;
  picker: AutomationTriggerPicker;
}) {
  const { t } = useLocale();
  const {
    atLimit,
    triggerOpen,
    triggerQuery,
    triggerCategory,
    triggerButton,
    triggerCategoryAnchors,
    triggerCategories,
    setTriggerQuery,
    setTriggerCategory,
    setTriggerOpen,
    selectTrigger,
    updateTrigger,
    removeTrigger,
    triggerReady,
    toggleTriggerMenu,
  } = picker;

  return (
    <section>
      <SectionTitle>{t("automations.section_triggers")}</SectionTitle>
      <div className="mt-3 rounded-md border border-content/10">
        {triggers.length > 0 ? (
          <ul className="px-3 py-1.5">
            {triggers.map((trigger) => (
              <li key={trigger.id}>
                <TriggerRow
                  trigger={trigger}
                  cwd={cwd}
                  onChange={updateTrigger}
                  onRemove={() => removeTrigger(trigger.id)}
                />
              </li>
            ))}
          </ul>
        ) : null}
        {triggers.length > 0 ? (
          <div className="border-t border-content/8" />
        ) : null}
        <button
          ref={triggerButton}
          type="button"
          aria-haspopup="menu"
          aria-expanded={triggerOpen}
          disabled={atLimit}
          onClick={toggleTriggerMenu}
          className={`flex h-12 w-full items-center gap-2 px-3 text-left text-[13px] text-content/55 transition-colors duration-150 ease-out hover:bg-content/4 hover:text-content disabled:pointer-events-none disabled:opacity-40 ${
            triggers.length > 0 ? "rounded-b-md" : "rounded-md"
          }`}
        >
          <Plus className="size-3.5" aria-hidden />
          {t("automations.add_trigger")}
        </button>
      </div>
      <Popover
        open={triggerOpen}
        anchor={triggerButton}
        side="bottom"
        align="start"
        gap={4}
        width={250}
        role="menu"
        aria-label={t("automations.choose_trigger")}
        layer={LAYER.popover}
        ignore="[data-trigger-submenu]"
        onDismiss={() => {
          setTriggerCategory(null);
          setTriggerOpen(false);
        }}
        className="overflow-hidden"
      >
        <label className="flex h-11 items-center gap-2.5 border-b border-stroke px-3 text-content/45 focus-within:text-content/70">
          <Search
            className="size-3.5 shrink-0"
            strokeWidth={1.75}
            aria-hidden
          />
          <span className="sr-only">{t("automations.search_triggers")}</span>
          <input
            autoFocus
            value={triggerQuery}
            onChange={(event) => setTriggerQuery(event.target.value)}
            placeholder={t("automations.search_triggers")}
            className="min-w-0 flex-1 bg-transparent text-[13px] text-content outline-none placeholder:text-content/35"
          />
        </label>
        <div className="p-1">
          {triggerCategories.map((option) => {
            const ready = triggerReady(option.value);
            return (
              <button
                key={option.value}
                ref={(node) => {
                  if (node) triggerCategoryAnchors.current[option.value] = node;
                  else delete triggerCategoryAnchors.current[option.value];
                }}
                type="button"
                role="menuitem"
                aria-haspopup={ready ? "menu" : undefined}
                aria-expanded={triggerCategory === option.value}
                aria-disabled={ready ? undefined : true}
                title={
                  ready
                    ? undefined
                    : t("automations.connect_settings", {
                        provider: option.labelKey
                          ? t(option.labelKey)
                          : (option.label ?? ""),
                      })
                }
                onMouseEnter={() =>
                  setTriggerCategory(ready ? option.value : null)
                }
                onFocus={() => setTriggerCategory(ready ? option.value : null)}
                onClick={() => {
                  if (!ready) return;
                  setTriggerCategory(option.value);
                }}
                className={`flex h-9 w-full items-center gap-2 rounded-lg px-2 text-left text-[13px] ${
                  !ready
                    ? "cursor-default text-content/35"
                    : triggerCategory === option.value
                      ? "bg-selection text-content"
                      : "text-content/70 hover:bg-content/5 hover:text-content"
                }`}
              >
                <TriggerMark
                  kind={option.value}
                  className="size-3.5 shrink-0"
                />
                <span className="min-w-0 flex-1 truncate">
                  {option.labelKey ? t(option.labelKey) : (option.label ?? "")}
                </span>
                {ready ? (
                  <ChevronRight className="size-3.5 text-content/45" aria-hidden />
                ) : (
                  <span className="shrink-0 text-[11px] text-content/35">
                    {t("automations.not_connected")}
                  </span>
                )}
              </button>
            );
          })}
          {triggerCategories.length === 0 ? (
            <p className="px-2 py-5 text-center text-[12px] text-content/40">
              {t("automations.no_trigger_match")}
            </p>
          ) : null}
        </div>
      </Popover>
      <Popover
        open={
          triggerOpen &&
          triggerCategory != null &&
          triggerCategories.some(
            (option) => option.value === triggerCategory,
          ) &&
          triggerReady(triggerCategory)
        }
        anchor={
          triggerCategory
            ? (triggerCategoryAnchors.current[triggerCategory] ?? null)
            : null
        }
        side="right"
        align="start"
        gap={4}
        width={220}
        maxHeight={360}
        role="menu"
        aria-label={
          triggerCategory
            ? t("automations.events_aria", {
                name: triggerName(triggerCategory, t),
              })
            : undefined
        }
        layer={LAYER.submenu}
        data-trigger-submenu
        onDismiss={(reason) => {
          if (reason === "escape") setTriggerCategory(null);
        }}
        className="overflow-y-auto p-1"
      >
        {triggerCategory
          ? TRIGGER_EVENTS[triggerCategory].map((event) => (
              <button
                key={event.value}
                type="button"
                role="menuitem"
                onClick={() => selectTrigger(triggerCategory, event)}
                className="flex h-9 w-full items-center rounded-lg px-2 text-left text-[13px] text-content/75 hover:bg-content/5 hover:text-content"
              >
                {t(event.labelKey)}
              </button>
            ))
          : null}
      </Popover>
    </section>
  );
}
