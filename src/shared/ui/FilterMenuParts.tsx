import type { ReactNode } from "react";
import { Check } from "./icons";

export interface FilterMenuSectionLabelProps {
  children: ReactNode;
}

/** Section heading used by the session and inbox filter popovers. */
export function FilterMenuSectionLabel({
  children,
}: FilterMenuSectionLabelProps) {
  return (
    <div className="px-2 pb-0.5 pt-2 text-[10px] font-semibold uppercase tracking-[0.08em] text-content/40">
      {children}
    </div>
  );
}

export interface FilterMenuCheckItemProps {
  label: string;
  checked: boolean;
  icon?: ReactNode;
  onClick: () => void;
}

/** A checkable row with an optional leading icon. */
export function FilterMenuCheckItem({
  label,
  checked,
  icon,
  onClick,
}: FilterMenuCheckItemProps) {
  return (
    <button
      type="button"
      role="menuitemcheckbox"
      aria-checked={checked}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className="flex h-7 w-full items-center gap-2 rounded-lg px-2 text-left text-[13px] leading-none text-content hover:bg-content/5 focus-visible:bg-content/10 focus-visible:outline-2 focus-visible:outline-accent"
    >
      {icon}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {checked ? (
        <Check className="size-3.5 shrink-0" strokeWidth={2.25} />
      ) : null}
    </button>
  );
}

export interface FilterMenuClearRowProps {
  label: string;
  onClick: () => void;
}

/** The reset action at the bottom of a filter menu. */
export function FilterMenuClearRow({
  label,
  onClick,
}: FilterMenuClearRowProps) {
  return (
    <>
      <div role="separator" className="my-1 h-px bg-stroke" />
      <button
        type="button"
        role="menuitem"
        onMouseDown={(event) => event.preventDefault()}
        onClick={onClick}
        className="flex h-7 w-full items-center rounded-lg px-2 text-left text-[13px] leading-none text-content/70 hover:bg-content/5 hover:text-content focus-visible:bg-content/10 focus-visible:text-content focus-visible:outline-2 focus-visible:outline-accent"
      >
        {label}
      </button>
    </>
  );
}
