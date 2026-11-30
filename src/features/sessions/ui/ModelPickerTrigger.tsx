import {
  Fragment,
  useSyncExternalStore,
  type ReactNode,
  type RefObject,
} from "react";
import { useLocale } from "../../../shared/lib/locale";
import { Switch } from "../../../shared/ui/Switch";
import { ChevronDown } from "../../../shared/ui/icons";
import {
  getModelSnapshot,
  isFastSettingId,
  modelEffortSetting,
  subscribeModels,
  type AgentModel,
  type ModelSetting,
} from "../model/models";
import { HARNESS_TITLE, type HarnessId } from "../model/session";
import { HarnessIcon } from "./HarnessIcon";
import {
  settingLabel,
  settingValue,
  settingValueLabel,
} from "./modelSettingLabels";
import {
  controlClass,
  isEffortSetting,
  SelectPill,
  textControlClass,
  type Variant,
} from "./ModelSettingControl";
import { pillSettings } from "./modelPickerSettings";
import { useModelSource } from "./modelSource";
import { MOD } from "../../../platform/tauri/platform";
import "./ModelPicker.css";

export function ModelPickerTrigger({
  current,
  values,
  catalogFailed,
  open,
  recentOpen,
  hideSettings,
  variant,
  triggerLabel,
  labelClassName,
  buttonRef,
  onToggle,
  onOpenRecent,
  onPrefetch,
}: {
  current: AgentModel;
  values: Record<string, string>;
  catalogFailed: boolean;
  open: boolean;
  recentOpen: boolean;
  hideSettings: boolean;
  variant: Variant;
  triggerLabel?: string;
  labelClassName: string;
  buttonRef: RefObject<HTMLButtonElement | null>;
  onToggle: () => void;
  onOpenRecent: () => void;
  onPrefetch: () => void;
}) {
  const { t } = useLocale();
  const effortSetting = hideSettings ? undefined : modelEffortSetting(current);
  const effortLabel = effortSetting
    ? settingValueLabel(effortSetting, values)
    : undefined;
  const title = [
    HARNESS_TITLE[current.harness],
    current.provider?.name,
    current.name,
    effortLabel,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <button
      ref={buttonRef}
      type="button"
      title={
        triggerLabel
          ? `${triggerLabel} · ${title}`
          : `${title} · ${t("model.trigger_hint", { mod: MOD })}${
              catalogFailed ? ` · ${t("model.catalog_attention")}` : ""
            }`
      }
      aria-label={
        triggerLabel ??
        `${HARNESS_TITLE[current.harness]}${
          current.provider ? `, ${current.provider.name},` : ""
        } ${current.name}${
          effortLabel ? `, ${t("model.trigger_effort")} ${effortLabel}` : ""
        }${catalogFailed ? `, ${t("model.catalog_attention")}` : ""}`
      }
      aria-keyshortcuts={`${MOD}.`}
      aria-expanded={open || recentOpen}
      aria-haspopup={hideSettings ? "dialog" : "menu"}
      onMouseDown={(event) => event.preventDefault()}
      onMouseEnter={onPrefetch}
      onFocus={onPrefetch}
      onContextMenu={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onOpenRecent();
      }}
      onClick={onToggle}
      className={
        variant === "text"
          ? textControlClass(open, "shrink-0 gap-1.5")
          : variant === "plain"
            ? `-mx-1.5 flex h-7 shrink-0 items-center gap-2 rounded-md px-1.5 text-[12px] text-content/85 ${
                open ? "bg-content/8" : "hover:bg-content/6"
              }`
            : `flex h-6.5 shrink-0 items-center gap-1 rounded-md px-1.5 ${
                open
                  ? "bg-toolbar-control text-content"
                  : "bg-toolbar-control text-content hover:bg-toolbar-control-hover"
              }`
      }
    >
      <HarnessIcon
        harness={current.harness}
        className={`${variant === "pill" ? "size-4" : "size-3.5"} shrink-0`}
      />
      <span
        className={`whitespace-nowrap ${variant === "pill" ? "text-[11px]" : ""} ${labelClassName}`}
      >
        {triggerLabel ?? current.name}
      </span>
      {catalogFailed ? (
        <span
          aria-hidden
          className="size-1.5 shrink-0 rounded-full bg-amber-400"
        />
      ) : null}
      {!triggerLabel && effortLabel ? (
        <span
          className={`shrink-0 text-content/50 ${variant === "pill" ? "text-[11px]" : ""} ${labelClassName}`}
        >
          {effortLabel}
        </span>
      ) : null}
      {variant === "text" ? null : (
        <ChevronDown
          aria-hidden
          className={`size-3 shrink-0 text-content/50 transition-transform duration-150 motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
          strokeWidth={1.75}
        />
      )}
    </button>
  );
}

export function ModelControlPills({
  harness,
  model,
  values,
  variant = "pill",
  labelClassName,
  onSettingsChange,
  onClose,
}: {
  harness: HarnessId;
  model: string;
  values: Record<string, string>;
  variant?: Variant;
  labelClassName?: string;
  onSettingsChange: (settings: Record<string, string>) => void;
  onClose?: () => void;
}) {
  const catalogVersion = useSyncExternalStore(
    subscribeModels,
    getModelSnapshot,
    getModelSnapshot,
  );
  void catalogVersion;
  const current = useModelSource().resolve(harness, model);
  const pills = pillSettings(current);
  const effort = pills.find(
    (setting) => setting.kind === "select" && isEffortSetting(setting),
  );
  const groupedSettings = effort
    ? pills.filter((setting) => isFastSettingId(setting.id))
    : [];
  if (pills.length === 0) return null;
  return (
    <>
      {pills.map((setting) => {
        if (groupedSettings.some((grouped) => grouped.id === setting.id)) {
          return null;
        }
        return setting.kind === "toggle" ? (
          <TogglePill
            key={setting.id}
            setting={setting}
            values={values}
            variant={variant}
            onSettingsChange={onSettingsChange}
          />
        ) : (
          <SelectPill
            key={setting.id}
            setting={setting}
            values={values}
            variant={variant}
            labelClassName={labelClassName}
            onSettingsChange={onSettingsChange}
            onClose={onClose}
            additionalSettings={
              setting.id === effort?.id ? groupedSettings : undefined
            }
          />
        );
      })}
    </>
  );
}

/**
 * Each model setting as its own labelled row, for property lists like a
 * details panel. `row` lays out one label and its control.
 */
export function ModelSettingRows({
  harness,
  model,
  values,
  side = "top",
  onSettingsChange,
  row,
}: {
  harness: HarnessId;
  model: string;
  values: Record<string, string>;
  side?: "top" | "bottom";
  onSettingsChange: (settings: Record<string, string>) => void;
  row: (setting: {
    id: string;
    label: string;
    control: ReactNode;
  }) => ReactNode;
}) {
  const { t } = useLocale();
  const catalogVersion = useSyncExternalStore(
    subscribeModels,
    getModelSnapshot,
    getModelSnapshot,
  );
  void catalogVersion;
  const current = useModelSource().resolve(harness, model);
  return (
    <>
      {pillSettings(current).map((setting) => (
        <Fragment key={setting.id}>
          {row({
            id: setting.id,
            label: settingLabel(setting, t),
            control:
              setting.kind === "toggle" ? (
                <TogglePill
                  setting={setting}
                  values={values}
                  variant="plain"
                  onSettingsChange={onSettingsChange}
                />
              ) : (
                <SelectPill
                  setting={setting}
                  values={values}
                  variant="plain"
                  side={side}
                  onSettingsChange={onSettingsChange}
                />
              ),
          })}
        </Fragment>
      ))}
    </>
  );
}

function TogglePill({
  setting,
  values,
  variant = "pill",
  onSettingsChange,
}: {
  setting: ModelSetting;
  values: Record<string, string>;
  variant?: Variant;
  onSettingsChange: (settings: Record<string, string>) => void;
}) {
  const { t } = useLocale();
  const on = settingValue(setting, values) === "true";
  const toggle = () =>
    onSettingsChange({ ...values, [setting.id]: on ? "false" : "true" });
  if (variant === "plain") {
    // A compact switch, short enough to keep its row the height of the rest.
    return (
      <Switch
        label={setting.label}
        on={on}
        onChange={toggle}
        small
        title={`${setting.label}: ${t(on ? "model.on" : "model.off")}`}
        data={{ "data-model-control": "" }}
        onMouseDown={(event) => event.preventDefault()}
      />
    );
  }
  return (
    <button
      type="button"
      title={`${setting.label}: ${t(on ? "model.on" : "model.off")}`}
      aria-label={`${setting.label}: ${t(on ? "model.on" : "model.off")}`}
      aria-pressed={on}
      data-model-control
      onMouseDown={(event) => event.preventDefault()}
      onClick={toggle}
      className={controlClass(variant)}
    >
      <span
        className={`min-w-0 truncate ${variant === "pill" ? "text-[11px]" : ""} ${
          on ? "" : variant === "text" ? "opacity-50" : "text-content/50"
        }`}
      >
        {setting.label}
      </span>
    </button>
  );
}
