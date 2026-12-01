import { useRef, useState, type ReactNode } from "react";
import { Popover } from "../../../shared/ui/Popover";
import { LAYER } from "../../../shared/lib/layers";
import { Check, ChevronDown } from "../../../shared/ui/icons";

/** A labelled dropdown used by the add-server form. */
export function McpSettingsPicker<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string; icon?: ReactNode }[];
  onChange: (value: T) => void;
}) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const selected = options.find((option) => option.value === value);
  return (
    <div ref={anchor} className="relative min-w-0">
      <span className="text-xs text-content/65">{label}</span>
      <button
        ref={trigger}
        type="button"
        aria-label={`${label}: ${selected?.label ?? value}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="mt-1 flex h-8 w-full items-center gap-2 rounded-md border border-content/10 bg-content/5 px-2 text-left text-[12px] text-content outline-none hover:border-content/20 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
      >
        {selected?.icon}
        <span className="min-w-0 flex-1 truncate">
          {selected?.label ?? value}
        </span>
        <ChevronDown
          aria-hidden
          className={`size-3.5 shrink-0 text-content/50 transition-transform ${open ? "rotate-180" : ""}`}
          strokeWidth={1.75}
        />
      </button>
      <Popover
        open={open}
        anchor={anchor}
        side="bottom"
        align="start"
        width={240}
        maxHeight={320}
        layer={LAYER.dialogPopover}
        autoFocus
        onDismiss={() => setOpen(false)}
        role="listbox"
        aria-label={label}
        data-dialog-popover
        onKeyDown={(event) => {
          if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
          event.preventDefault();
          const choices = Array.from(
            event.currentTarget.querySelectorAll<HTMLButtonElement>(
              '[role="option"]',
            ),
          );
          if (choices.length === 0) return;
          const current = choices.findIndex(
            (choice) => choice === document.activeElement,
          );
          const direction = event.key === "ArrowDown" ? 1 : -1;
          const next =
            current < 0
              ? direction === 1
                ? 0
                : choices.length - 1
              : (current + direction + choices.length) % choices.length;
          choices[next].focus();
        }}
        className="overflow-y-auto overscroll-contain p-1"
      >
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            role="option"
            aria-selected={value === option.value}
            onClick={() => {
              onChange(option.value);
              setOpen(false);
              trigger.current?.focus();
            }}
            className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12px] focus-visible:outline-2 focus-visible:outline-accent ${value === option.value ? "bg-selection text-content" : "text-content hover:bg-content/5"}`}
          >
            {option.icon}
            <span className="min-w-0 flex-1 truncate">{option.label}</span>
            {value === option.value ? (
              <Check aria-hidden className="size-3.5 shrink-0" />
            ) : null}
          </button>
        ))}
      </Popover>
    </div>
  );
}
