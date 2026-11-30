import type { MouseEvent } from "react";

/**
 * The one switch control. Every call site gets the same keyboard focus ring
 * and ARIA state; a sound cue stays an explicit choice of the caller so this
 * shared component does not reach into a feature's sound model.
 */
export function Switch({
  id,
  label,
  labelledBy,
  on,
  onChange,
  disabled = false,
  describedBy,
  small = false,
  tone = "accent",
  title,
  onMouseDown,
  onToggle,
  data,
}: {
  id?: string;
  label?: string;
  labelledBy?: string;
  on: boolean;
  onChange: (on: boolean) => void;
  disabled?: boolean;
  describedBy?: string;
  small?: boolean;
  tone?: "accent" | "danger";
  title?: string;
  onMouseDown?: (event: MouseEvent<HTMLButtonElement>) => void;
  onToggle?: () => void;
  data?: Record<`data-${string}`, string>;
}) {
  // Arbitrary data-* attributes are spread first so a string-keyed `data`
  // object cannot clobber the switch's role, name or checked state.
  return (
    <button
      {...data}
      id={id}
      type="button"
      role="switch"
      aria-label={label}
      aria-labelledby={labelledBy}
      aria-checked={on}
      aria-describedby={describedBy ?? undefined}
      title={title}
      disabled={disabled}
      onMouseDown={onMouseDown}
      onClick={() => {
        onChange(!on);
        onToggle?.();
      }}
      className={`relative shrink-0 rounded-full transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-40 ${
        small ? "h-4 w-7" : "h-5 w-9"
      } ${on ? (tone === "danger" ? "bg-red-500" : "bg-accent") : "bg-content/20"}`}
    >
      <span
        className={`absolute top-0.5 left-0.5 rounded-full bg-white transition-transform ${
          small ? "size-3" : "size-4"
        } ${on ? (small ? "translate-x-3" : "translate-x-4") : "translate-x-0"}`}
      />
    </button>
  );
}
