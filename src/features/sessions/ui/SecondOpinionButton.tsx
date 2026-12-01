import {
  ChevronDown,
  MessageMultiple,
  Replace,
} from "../../../shared/ui/icons";
import { useRef } from "react";
import type { HarnessId, ModelTarget } from "../model/session";
import {
  useSecondOpinionPicker,
  type SecondOpinionProps,
} from "./SecondOpinionPicker";
import { SecondOpinionMenu } from "./SecondOpinionMenu";

const DEFAULT_TRIGGER_CLASS =
  "rounded-md p-1 disabled:pointer-events-none disabled:opacity-40";

export function HandoffButton({
  from,
  onPick,
}: Pick<SecondOpinionProps, "from" | "onPick">) {
  return (
    <SecondOpinionButton
      from={from}
      onPick={onPick}
      icon={Replace}
      title="card.handoff.title"
      disabledTitle="second.handoff_disabled"
      description="second.handoff_desc"
      menuLabel="second.handoff_menu"
    />
  );
}

export function BuildTargetButton({
  from,
  model,
  settings,
  disabled,
  onPick,
}: {
  from: HarnessId;
  model?: string;
  settings?: Record<string, string>;
  disabled?: boolean;
  onPick: (target: ModelTarget) => void;
}) {
  return (
    <SecondOpinionButton
      from={from}
      fromModel={model}
      fromSettings={settings}
      onPick={onPick}
      icon={ChevronDown}
      title="second.build"
      disabledTitle="second.build_disabled"
      description="second.build_desc"
      menuLabel="second.build_menu"
      includeCurrent
      disabled={disabled}
      triggerClassName="flex h-6 w-6 shrink-0 items-center justify-center rounded-r-md border-l border-background-base/20 bg-content text-background-base hover:bg-content/90 disabled:pointer-events-none disabled:opacity-40"
    />
  );
}

export function SecondOpinionButton(props: SecondOpinionProps) {
  const picker = useSecondOpinionPicker(props);
  const {
    icon: Icon = MessageMultiple,
    triggerClassName,
  } = props;
  const button = useRef<HTMLButtonElement>(null);
  const dismiss = (restoreFocus: boolean) => {
    picker.setOpen(false);
    if (restoreFocus) button.current?.focus();
  };

  return (
    <>
      <button
        ref={button}
        type="button"
        title={picker.label}
        aria-label={picker.label}
        aria-haspopup="menu"
        aria-expanded={picker.open}
        disabled={picker.disabled}
        className={
          triggerClassName ??
          `${DEFAULT_TRIGGER_CLASS} ${
            picker.open
              ? "bg-content/8 text-content/70"
              : "text-content/40 hover:bg-content/8 hover:text-content/70"
          }`
        }
        onClick={() => {
          if (picker.disabled) return;
          picker.setOpen((value) => !value);
        }}
      >
        <Icon aria-hidden className="size-3.5" strokeWidth={1.75} />
      </button>
      {picker.open ? (
        <SecondOpinionMenu
          picker={picker}
          anchor={button}
          dismiss={dismiss}
        />
      ) : null}
    </>
  );
}
