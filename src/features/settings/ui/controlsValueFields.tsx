import { useContext, useState } from "react";
import { SettingDescription } from "./settingsContext";

/**
 * Numeric settings fields: the slider with a read-only readout, plus the
 * editable number input that replaces it when a value can be typed.
 */

function NumberValue({
  label,
  value,
  min,
  max,
  step,
  onChange,
  disabled,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  disabled: boolean;
}) {
  const describedBy = useContext(SettingDescription);
  const [draft, setDraft] = useState<string | null>(null);
  const commit = (raw: string) => {
    const parsed = Number(raw.replace(",", "."));
    if (raw.trim() !== "" && Number.isFinite(parsed)) {
      const next = Math.min(max, Math.max(min, parsed));
      if (next !== value) onChange(next);
    }
    setDraft(null);
  };
  return (
    <span className="flex w-14 shrink-0 items-center justify-end gap-0.5">
      <input
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        step={step}
        value={draft ?? String(value)}
        aria-label={label}
        aria-describedby={describedBy ?? undefined}
        disabled={disabled}
        onChange={(event) => {
          const raw = event.target.value;
          setDraft(raw);
          const parsed = Number(raw.replace(",", "."));
          if (
            raw !== "" &&
            Number.isFinite(parsed) &&
            parsed >= min &&
            parsed <= max
          ) {
            onChange(parsed);
          }
        }}
        onBlur={(event) => commit(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            commit(event.currentTarget.value);
            event.currentTarget.blur();
          } else if (event.key === "Escape") {
            setDraft(null);
          }
        }}
        className="settings-number-input w-9 rounded border border-content/10 bg-content/5 px-1 py-0.5 text-right text-[12px] text-content tabular-nums focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed"
      />
    </span>
  );
}

export function Slider({
  label,
  value,
  display,
  min,
  max,
  step = 1,
  onChange,
  onStart,
  onEnd,
  disabled = false,
  editable = false,
  unit,
  valueLabel,
}: {
  label: string;
  value: number;
  display: string;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  /** Called when a drag begins, so previews can render at a lower resolution. */
  onStart?: () => void;
  /** Called when the drag ends, so the final render can use full resolution. */
  onEnd?: () => void;
  disabled?: boolean;
  /** Replaces the read-only value with a field that accepts a number. */
  editable?: boolean;
  /** Suffix shown after an editable value, such as `%` or `px`. */
  unit?: string;
  /** Accessible name for the editable field, when the slider name is not enough. */
  valueLabel?: string;
}) {
  const describedBy = useContext(SettingDescription);
  return (
    <div
      className={`flex w-56 max-w-full items-center gap-3 ${disabled ? "opacity-40" : ""}`}
    >
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={display}
        aria-label={label}
        aria-describedby={describedBy ?? undefined}
        disabled={disabled}
        className="sidebar-opacity-slider min-w-0 flex-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed"
        onChange={(event) => onChange(Number(event.target.value))}
        onPointerDown={onStart}
        onPointerUp={onEnd}
        onPointerCancel={onEnd}
        onKeyDown={onStart}
        onKeyUp={onEnd}
        onBlur={onEnd}
      />
      {editable ? (
        <span className="flex shrink-0 items-center gap-0.5 text-[12px] text-content">
          <NumberValue
            label={valueLabel ?? label}
            value={value}
            min={min}
            max={max}
            step={step}
            onChange={onChange}
            disabled={disabled}
          />
          {unit ? (
            <span className="w-4 text-right text-content/60">{unit}</span>
          ) : null}
        </span>
      ) : (
        <span className="w-10 shrink-0 text-right text-[12px] text-content tabular-nums">
          {display}
        </span>
      )}
    </div>
  );
}
