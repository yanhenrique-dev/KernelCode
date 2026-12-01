import {
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import {
  getHarnessAvailabilitySnapshot,
  hasProbedHarnessAvailability,
  isHarnessAvailable,
  probeHarnessAvailability,
  subscribeHarnessAvailability,
} from "../../../integrations/harness/core/availability";
import { refreshHarnessCatalogs } from "../../../integrations/harness/core/registry";
import {
  getModelSnapshot,
  getPickerVisibilitySnapshot,
  hasLiveCatalog,
  isPickerProviderVisible,
  mergeModelSettings,
  modelEffortSetting,
  modelsFor,
  preferredModelId,
  subscribeModels,
  subscribePickerVisibility,
} from "../model/models";
import { secondOpinionTargets } from "../model/secondOpinion";
import type { HarnessId, ModelTarget } from "../model/session";
import type { IconComponent } from "../../../shared/ui/icons";
import { useLocale, type LocaleKey } from "../../../shared/lib/locale";

export type SecondOpinionProps = {
  from: HarnessId;
  fromModel?: string;
  fromSettings?: Record<string, string>;
  onPick: (target: ModelTarget) => void;
  icon?: IconComponent;
  title?: LocaleKey;
  disabledTitle?: LocaleKey;
  description?: LocaleKey;
  menuLabel?: LocaleKey;
  includeCurrent?: boolean;
  /**
   * Hide `fromModel` from `from`'s own model list instead of offering it
   * back as a target. Only the plain "Second opinion" button sets this —
   * `BuildTargetButton` still needs to reselect the same model to change
   * its effort, so it leaves this off.
   */
  excludeFromModel?: boolean;
  disabled?: boolean;
  triggerClassName?: string;
};

export type SecondOpinionMenuLevel = "providers" | "models" | "effort";

/** Catalog, selection and pick behavior behind `SecondOpinionButton`. */
export function useSecondOpinionPicker({
  from,
  fromModel,
  fromSettings,
  onPick,
  title,
  disabledTitle,
  description,
  menuLabel,
  includeCurrent = false,
  excludeFromModel = false,
  disabled: disabledByCaller = false,
}: SecondOpinionProps) {
  const availabilityVersion = useSyncExternalStore(
    subscribeHarnessAvailability,
    getHarnessAvailabilitySnapshot,
    getHarnessAvailabilitySnapshot,
  );
  const visibilityVersion = useSyncExternalStore(
    subscribePickerVisibility,
    getPickerVisibilitySnapshot,
    getPickerVisibilitySnapshot,
  );
  const catalogVersion = useSyncExternalStore(
    subscribeModels,
    getModelSnapshot,
    getModelSnapshot,
  );
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [modelActive, setModelActive] = useState(0);
  const [effortActive, setEffortActive] = useState(0);
  const [menuLevel, setMenuLevel] = useState<SecondOpinionMenuLevel>(
    "providers",
  );
  const { t } = useLocale();
  const titleText = t(title ?? "card.second.opinion");
  const disabledTitleText = t(disabledTitle ?? "second.no_model");
  const descriptionText = t(description ?? "second.opinion_desc");
  const menuLabelText = t(menuLabel ?? "second.opinion_menu");

  const probed = hasProbedHarnessAvailability();
  const targets = useMemo(() => {
    void availabilityVersion;
    void visibilityVersion;
    return secondOpinionTargets(from, {
      installed: isHarnessAvailable,
      visible: isPickerProviderVisible,
      probed,
      includeCurrent,
    });
  }, [from, includeCurrent, probed, availabilityVersion, visibilityVersion]);
  const targetsKey = targets.join(",");

  const activeHarness = targets[active];
  const models = useMemo(() => {
    void catalogVersion;
    if (!activeHarness) return [];
    const list = modelsFor(activeHarness);
    // The current model is not a second opinion on itself, so it is not an
    // option once the picker lets the turn's own harness back in.
    return excludeFromModel && activeHarness === from && fromModel
      ? list.filter((model) => model.id !== fromModel)
      : list;
  }, [activeHarness, catalogVersion, from, fromModel, excludeFromModel]);
  const preferred =
    activeHarness != null
      ? activeHarness === from && fromModel && !excludeFromModel
        ? fromModel
        : preferredModelId(activeHarness)
      : undefined;
  const activeModel = models[modelActive];
  const activeEffort = activeModel
    ? modelEffortSetting(activeModel)
    : undefined;
  const selectedEffortValue = activeEffort
    ? activeModel.id === fromModel
      ? (fromSettings?.[activeEffort.id] ?? activeEffort.value)
      : activeEffort.value
    : undefined;

  useEffect(() => {
    if (!open) return;
    void probeHarnessAvailability();
  }, [open]);

  useEffect(() => {
    if (!open || !activeHarness) return;
    void refreshHarnessCatalogs([activeHarness]);
  }, [open, activeHarness]);

  useEffect(() => {
    setActive(0);
    setMenuLevel("providers");
  }, [open, targetsKey]);

  useEffect(() => {
    if (!activeHarness) {
      setModelActive(0);
      return;
    }
    const index = models.findIndex((model) => model.id === preferred);
    setModelActive(index >= 0 ? index : 0);
  }, [activeHarness, preferred, models]);

  useEffect(() => {
    if (!activeEffort) {
      setEffortActive(0);
      return;
    }
    const index = activeEffort.options.findIndex(
      (option) => option.value === selectedEffortValue,
    );
    setEffortActive(index >= 0 ? index : 0);
  }, [activeEffort, selectedEffortValue]);

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    window.addEventListener("resize", close);
    return () => window.removeEventListener("resize", close);
  }, [open]);

  // With the current model hidden, a target harness only counts as usable
  // if it still has a model left to offer once that exclusion is applied.
  // A harness whose catalog has not loaded yet (it has no built-in fallback
  // list) cannot be confirmed empty, so it gets the benefit of the doubt
  // rather than disabling the button before the menu can even open to trigger
  // `refreshHarnessCatalogs`.
  const hasSelectableModel =
    !excludeFromModel || !fromModel
      ? true
      : targets.some((harness) => {
          if (!hasLiveCatalog(harness)) return true;
          const list = modelsFor(harness);
          return harness === from
            ? list.some((model) => model.id !== fromModel)
            : list.length > 0;
        });
  const noTargets = targets.length === 0 || !hasSelectableModel;
  const disabled = disabledByCaller || noTargets;
  const label = noTargets ? disabledTitleText : titleText;

  const pick = (model: (typeof models)[number], effortValue?: string) => {
    const effort = modelEffortSetting(model);
    const modelSettings = mergeModelSettings(model, {
      ...(model.id === fromModel ? fromSettings : undefined),
      ...(effort && effortValue ? { [effort.id]: effortValue } : {}),
    });
    setOpen(false);
    onPick({ harness: model.harness, model: model.id, modelSettings });
  };

  const openModels = () => {
    if (models.length > 0) setMenuLevel("models");
  };

  const openEffortOrPick = (model: (typeof models)[number]) => {
    if (modelEffortSetting(model)?.options.length) {
      setMenuLevel("effort");
    } else {
      pick(model);
    }
  };

  return {
    open,
    setOpen,
    targets,
    probed,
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
    descriptionText,
    disabledTitleText,
    menuLabelText,
    disabled,
    label,
    pick,
    openModels,
    openEffortOrPick,
  };
}

export type SecondOpinionPickerState = ReturnType<
  typeof useSecondOpinionPicker
>;
