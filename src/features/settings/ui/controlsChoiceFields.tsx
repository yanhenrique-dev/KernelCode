import { useContext, useLayoutEffect, useRef, useState } from "react";
import { Switch } from "../../../shared/ui/Switch";
import { motionIsReduced } from "../../../shared/lib/motion";
import { playCue } from "../model/sounds";
import { SettingDescription } from "./settingsContext";

/**
 * Choice controls: the segmented radio group with its sliding pill, and the
 * switch wrapper that reports sound cues.
 */

export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  optionIdPrefix,
  disabled = false,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  optionIdPrefix?: string;
  disabled?: boolean;
}) {
  const describedBy = useContext(SettingDescription);
  const group = useRef<HTMLDivElement | null>(null);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const [pill, setPill] = useState<{ left: number; width: number } | null>(
    null,
  );

  // No dependency list on purpose: a commit can move the buttons (value,
  // options, font load) without React knowing. The equality guard below keeps
  // the measurement from looping.
  useLayoutEffect(() => {
    const container = group.current;
    const index = options.findIndex((option) => option.value === value);
    const button = buttons.current[index];
    if (!container || !button) {
      setPill(null);
      return;
    }
    const buttonRect = button.getBoundingClientRect();
    const containerRect = container.getBoundingClientRect();
    // Absolute children sit on the padding box, so skip the container border.
    const left =
      buttonRect.left -
      containerRect.left -
      container.clientLeft +
      container.scrollLeft;
    const next = { left, width: buttonRect.width };
    setPill((previous) =>
      previous && previous.left === next.left && previous.width === next.width
        ? previous
        : next,
    );
  });

  // A responsive resize outside React must keep the pill aligned. The observer
  // only bumps a render; the layout effect above does the measuring.
  useLayoutEffect(() => {
    const container = group.current;
    if (!container || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      setPill((previous) => (previous ? { ...previous } : previous));
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  // Arrow keys move both the selection and focus, as a radio group expects.
  const move = (delta: number) => {
    if (disabled) return;
    const index = options.findIndex((option) => option.value === value);
    if (index < 0) return;
    const nextIndex = Math.min(options.length - 1, Math.max(0, index + delta));
    const next = options[nextIndex];
    if (next && next.value !== value) {
      onChange(next.value);
      buttons.current[nextIndex]?.focus();
    }
  };
  return (
    <div
      ref={group}
      role="radiogroup"
      aria-label={label}
      aria-describedby={describedBy ?? undefined}
      aria-disabled={disabled || undefined}
      onKeyDown={(event) => {
        if (event.key === "ArrowRight" || event.key === "ArrowDown") {
          event.preventDefault();
          move(1);
        } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
          event.preventDefault();
          move(-1);
        }
      }}
      className={`relative inline-grid max-w-full shrink-0 gap-0.5 rounded-md border border-content/10 p-0.5 text-[12px] ${
        disabled ? "opacity-50" : ""
      }`}
      style={{
        gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))`,
      }}
    >
      {pill ? (
        <span
          aria-hidden="true"
          data-segmented-pill=""
          // Absolute thumb with the Switch transition language; the width
          // varies per option, so transform and width are the only animated
          // properties. It moves on selection, never on hover.
          className="pointer-events-none absolute inset-y-0.5 left-0 z-0 rounded-[5px] bg-selection transition-[transform,width]"
          style={{
            transform: `translate3d(${pill.left}px, 0, 0)`,
            width: pill.width,
            ...(motionIsReduced() ? { transition: "none" } : {}),
          }}
        />
      ) : null}
      {options.map((option, index) => (
        <button
          id={
            optionIdPrefix
              ? `${optionIdPrefix}-${option.value.toLowerCase()}`
              : undefined
          }
          key={option.value}
          ref={(element) => {
            buttons.current[index] = element;
          }}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          disabled={disabled}
          tabIndex={disabled ? -1 : value === option.value ? 0 : -1}
          onClick={() => onChange(option.value)}
          className={`relative z-10 min-w-0 rounded-[5px] px-2.5 py-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-default ${
            value === option.value ? "text-content" : "text-content/50"
          } ${disabled ? "" : "hover:text-content"}`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({
  label,
  on,
  onChange,
  disabled = false,
}: {
  label: string;
  on: boolean;
  onChange: (on: boolean) => void;
  disabled?: boolean;
}) {
  const describedBy = useContext(SettingDescription);
  return (
    <Switch
      label={label}
      on={on}
      onChange={onChange}
      disabled={disabled}
      describedBy={describedBy ?? undefined}
      onToggle={() => playCue("switch")}
    />
  );
}
