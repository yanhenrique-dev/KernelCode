import { useEffect, useMemo, useRef, useState } from "react";
import { useLocale } from "../../../shared/lib/locale";
import {
  createAutomationTrigger,
  type AutomationTrigger,
  type AutomationTriggerKind,
} from "../model/automations";
import { TRIGGER_CATEGORIES, type TriggerEvent } from "./AutomationTriggers";

const MAX_TRIGGERS = 20;

/**
 * State for the add-trigger menu lives in the editor, not in the settings
 * subtree, so switching to the history tab does not reset an open menu.
 */
export function useAutomationTriggerPicker({
  triggers,
  triggerReady,
  onChange,
}: {
  triggers: AutomationTrigger[];
  triggerReady: (kind: AutomationTriggerKind) => boolean;
  onChange: (triggers: AutomationTrigger[]) => void;
}) {
  const { t } = useLocale();
  const [triggerOpen, setTriggerOpen] = useState(false);
  const [triggerQuery, setTriggerQuery] = useState("");
  const [triggerCategory, setTriggerCategory] =
    useState<AutomationTriggerKind | null>(null);
  const triggerButton = useRef<HTMLButtonElement>(null);
  const triggerCategoryAnchors = useRef<
    Partial<Record<AutomationTriggerKind, HTMLButtonElement>>
  >({});
  const triggerCategories = useMemo(
    () =>
      TRIGGER_CATEGORIES.filter((option) =>
        (option.labelKey ? t(option.labelKey) : (option.label ?? ""))
          .toLocaleLowerCase()
          .includes(triggerQuery.toLocaleLowerCase()),
      ),
    [triggerQuery, t],
  );
  useEffect(() => {
    if (
      triggerCategory &&
      !triggerCategories.some((option) => option.value === triggerCategory)
    ) {
      setTriggerCategory(null);
    }
  }, [triggerCategories, triggerCategory]);

  const selectTrigger = (kind: AutomationTriggerKind, event: TriggerEvent) => {
    if (triggers.length >= MAX_TRIGGERS || !triggerReady(kind)) {
      setTriggerCategory(null);
      setTriggerOpen(false);
      return;
    }
    onChange([...triggers, createAutomationTrigger(kind, event.value)]);
    setTriggerCategory(null);
    setTriggerOpen(false);
  };
  const updateTrigger = (next: AutomationTrigger) =>
    onChange(
      triggers.map((trigger) => (trigger.id === next.id ? next : trigger)),
    );
  const removeTrigger = (id: string) =>
    onChange(triggers.filter((trigger) => trigger.id !== id));

  return {
    atLimit: triggers.length >= MAX_TRIGGERS,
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
    toggleTriggerMenu: () => {
      setTriggerQuery("");
      setTriggerCategory(null);
      setTriggerOpen((open) => !open);
    },
  };
}

export type AutomationTriggerPicker = ReturnType<
  typeof useAutomationTriggerPicker
>;
