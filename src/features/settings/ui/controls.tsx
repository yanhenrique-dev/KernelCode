import {
  createContext,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  Fragment,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type Ref,
} from "react";
import { Check, ChevronDown, RotateCcw } from "../../../shared/ui/icons";
import { Popover } from "../../../shared/ui/Popover";
import { SlidingMenuList } from "../../../shared/ui/SlidingMenuList";
import { Switch } from "../../../shared/ui/Switch";
import { playCue } from "../model/sounds";
import { motionIsReduced } from "../../../shared/lib/motion";
import {
  RevealedSetting,
  SettingDescription,
  settingDomId,
} from "./settingsContext";

/**
 * The building blocks every Settings row is made of: the card, the row, and the
 * controls that sit on the right of it. The pages use these and nothing else
 * from here.
 */

/** Outer shell shared by open and collapsible cards. */
function SettingsCard({
  id,
  panelId,
  flash,
  header,
  panelRef,
  hidden,
  children,
}: {
  id?: string;
  panelId?: string;
  flash: boolean;
  header: ReactNode;
  panelRef?: Ref<HTMLDivElement>;
  hidden?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      id={id ? settingDomId(id) : undefined}
      data-setting-id={id}
      className="pt-8 first:pt-0"
    >
      {header}
      <div
        id={panelId}
        ref={panelRef}
        hidden={hidden}
        className={`overflow-hidden rounded-xl border bg-content/3 transition-colors ${
          flash ? "border-accent/60" : "border-content/10"
        }`}
      >
        {children}
      </div>
    </section>
  );
}

export function Group({
  id,
  title,
  description,
  action,
  children,
}: {
  /** Matches a `SETTINGS_INDEX` id when the whole card is the search target. */
  id?: string;
  title: ReactNode;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  const revealed = useContext(RevealedSetting);
  const flash = id != null && revealed === id;

  return (
    <SettingsCard
      id={id}
      flash={flash}
      header={
        <div className="flex items-end gap-4 pb-2.5">
          <div className="min-w-0 flex-1">
            <h2 className="text-[13px] font-semibold text-content">{title}</h2>
            {description ? (
              <p className="mt-1 text-[12px] leading-relaxed text-content/45">
                {description}
              </p>
            ) : null}
          </div>
          {action ? <div className="shrink-0 pb-0.5">{action}</div> : null}
        </div>
      }
    >
      {children}
    </SettingsCard>
  );
}

/** A rounded card with no heading, for always-visible content that needs no
 * group title of its own (the removed “Advanced” wrapper, for example). */
export function PlainCard({ children }: { children: ReactNode }) {
  return (
    <SettingsCard flash={false} header={null}>
      {children}
    </SettingsCard>
  );
}

/** True for sections the user can see; cards may defer their own IO until then. */
export const SettingsCardOpen = createContext(true);

export function CollapsibleGroup({
  id,
  title,
  description,
  defaultOpen = false,
  children,
}: {
  /** Matches a `SETTINGS_INDEX` id when the whole card is the search target. */
  id?: string;
  title: ReactNode;
  description?: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const revealed = useContext(RevealedSetting);
  const [open, setOpen] = useState(defaultOpen);
  const content = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const flash = id != null && revealed === id;

  useEffect(() => {
    if (!revealed) return;
    if (id != null && revealed === id) {
      setOpen(true);
      return;
    }
    const target = document.getElementById(settingDomId(revealed));
    if (target && content.current?.contains(target)) setOpen(true);
  }, [id, revealed]);

  return (
    <SettingsCard
      id={id}
      panelId={panelId}
      flash={flash}
      panelRef={content}
      hidden={!open}
      header={
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((value) => !value)}
          className="flex w-full items-end gap-4 pb-2.5 text-left focus-visible:outline-2 focus-visible:outline-accent"
        >
          <span className="min-w-0 flex-1">
            <span className="block text-[13px] font-semibold text-content">
              {title}
            </span>
            {description ? (
              <span className="mt-1 block text-[12px] leading-relaxed text-content/45">
                {description}
              </span>
            ) : null}
          </span>
          <ChevronDown
            className={`mb-1 size-3.5 shrink-0 text-content/45 transition-transform ${
              open ? "rotate-180" : ""
            }`}
            strokeWidth={1.75}
            aria-hidden
          />
        </button>
      }
    >
      <SettingsCardOpen value={open}>
        {children}
      </SettingsCardOpen>
    </SettingsCard>
  );
}

export function Row({
  id,
  label,
  description,
  divider = true,
  children,
}: {
  /** Matches a `SETTINGS_INDEX` id so search can scroll here. */
  id?: string;
  label: ReactNode;
  description?: ReactNode;
  divider?: boolean;
  children?: ReactNode;
}) {
  const revealed = useContext(RevealedSetting);
  const flash = id != null && revealed === id;
  const descriptionId = useId();

  return (
    <div
      id={id ? settingDomId(id) : undefined}
      data-setting-id={id}
      className={`settings-row flex items-start gap-6 px-4 py-3.5 transition-colors ${
        divider ? "border-b border-content/5 last:border-b-0" : ""
      } ${flash ? "bg-accent/10" : ""}`}
    >
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-medium text-content">{label}</div>
        {description ? (
          <p
            id={descriptionId}
            className="mt-1 text-[12px] leading-relaxed text-content/45"
          >
            {description}
          </p>
        ) : null}
      </div>
      <div className="settings-row-control flex min-w-0 max-w-[60%] shrink-0 flex-wrap items-center justify-end gap-2">
        <SettingDescription value={description ? descriptionId : null}>
          {children}
        </SettingDescription>
      </div>
    </div>
  );
}

/** A titled group inside a settings card, with room for a section-level action. */
export function CardSection({
  id,
  title,
  description,
  action,
  children,
}: {
  /** Matches a `SETTINGS_INDEX` id when search can scroll here. */
  id?: string;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      id={id ? settingDomId(id) : undefined}
      data-setting-id={id}
      className="border-b border-content/5 last:border-b-0 [&>.settings-row:last-child]:border-b-0"
    >
      <div className="flex items-end gap-4 px-4 pt-4 pb-2">
        <div className="min-w-0 flex-1">
          <h3 className="text-[12px] font-medium text-content/70">{title}</h3>
          {description ? (
            <p className="mt-1 text-[12px] leading-relaxed text-content/45">
              {description}
            </p>
          ) : null}
        </div>
        {action ? <div className="shrink-0 pb-0.5">{action}</div> : null}
      </div>
      {children}
    </section>
  );
}

export function ResetButton({
  label,
  ariaLabel,
  onClick,
  disabled = false,
}: {
  label: string;
  ariaLabel: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      className="inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-[11px] text-content/55 transition-colors hover:bg-content/5 hover:text-content focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-default disabled:opacity-35 disabled:hover:bg-transparent"
    >
      <RotateCcw className="size-3" aria-hidden />
      {label}
    </button>
  );
}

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
      buttonRect.left - containerRect.left - container.clientLeft + container.scrollLeft;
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

export function Select({
  label,
  value,
  options,
  onChange,
  onOpen,
}: {
  label: string;
  value: string;
  options: {
    value: string;
    label: string;
    icon?: ReactNode;
    /** Heading shown above the first option of a group. */
    group?: string;
  }[];
  onChange: (value: string) => void;
  onOpen?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(() =>
    Math.max(
      0,
      options.findIndex((option) => option.value === value),
    ),
  );
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const activeOption = useRef<HTMLButtonElement>(null);
  const listId = useId();
  const describedBy = useContext(SettingDescription);
  // `onOpen` is a notification, not a value to synchronise with: read the
  // latest handler without re-firing it when the parent re-renders.
  const onOpenRef = useRef(onOpen);
  onOpenRef.current = onOpen;
  const selected = options.find((option) => option.value === value);
  const activeId =
    options[active] != null ? `${listId}-opt-${active}` : undefined;

  useEffect(() => {
    if (!open) return;
    setActive(
      Math.max(
        0,
        options.findIndex((option) => option.value === value),
      ),
    );
  }, [open, value, options]);

  useEffect(() => {
    if (open) onOpenRef.current?.();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    activeOption.current?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  const pick = (next: string) => {
    onChange(next);
    setOpen(false);
    trigger.current?.focus();
  };

  const onMenuKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(options.length - 1, i + 1));
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
      return;
    }
    if (e.key === "Home") {
      e.preventDefault();
      setActive(0);
      return;
    }
    if (e.key === "End") {
      e.preventDefault();
      setActive(options.length - 1);
      return;
    }
    if (e.key === "Tab") {
      // Tab leaves the menu without committing the highlighted row. Moving
      // through a settings page must never change a value by accident.
      e.preventDefault();
      setOpen(false);
      trigger.current?.focus();
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      const option = options[active];
      if (option) pick(option.value);
    }
  };

  return (
    <div ref={root} className="relative max-w-52">
      <button
        type="button"
        ref={trigger}
        aria-label={`${label}: ${selected?.label ?? value}`}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-describedby={describedBy ?? undefined}
        title={selected?.label ?? value}
        onClick={() => setOpen((prev) => !prev)}
        className="flex w-full items-center justify-between gap-2 rounded-md border border-content/10 bg-content/5 px-2 py-1 text-left text-[12px] text-content hover:border-content/20 focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-1"
      >
        <span className="flex min-w-0 flex-1 items-center gap-1.5">
          {selected?.icon ? (
            <span className="grid size-4 shrink-0 place-items-center">
              {selected.icon}
            </span>
          ) : null}
          <span className="min-w-0 truncate">
            {selected ? selected.label : value}
          </span>
        </span>
        <ChevronDown
          aria-hidden
          className={`size-3.5 shrink-0 text-content/50 transition-transform ${open ? "rotate-180" : ""}`}
          strokeWidth={1.75}
        />
      </button>
      <Popover
        open={open}
        anchor={root}
        side="bottom"
        align="end"
        width={280}
        maxHeight={320}
        autoFocus
        onDismiss={(reason) => {
          setOpen(false);
          if (reason === "escape") trigger.current?.focus();
        }}
        role="listbox"
        aria-label={label}
        aria-activedescendant={activeId}
        tabIndex={-1}
        onKeyDown={onMenuKey}
        className="overflow-y-auto overscroll-contain p-1"
      >
        <SlidingMenuList
          activeKey={options[active] != null ? String(active) : null}
          onActive={(index) => setActive(index)}
          className="flex flex-col gap-0.5"
        >
          {options.map((option, index) => {
            const isSelected = option.value === value;
            const highlighted = index === active;
            const group = option.group?.trim();
            const startsGroup =
              !!group && group !== options[index - 1]?.group?.trim();
            return (
              <Fragment key={option.value}>
                {startsGroup ? (
                  <div
                    role="presentation"
                    className="relative z-10 px-2.5 pb-1 pt-2 text-[10px] font-medium uppercase tracking-wide text-content/40 first:pt-0.5"
                  >
                    {group}
                  </div>
                ) : null}
                <button
                  ref={highlighted ? activeOption : undefined}
                  type="button"
                  id={`${listId}-opt-${index}`}
                  role="option"
                  tabIndex={-1}
                  aria-selected={isSelected}
                  data-menu-row={index}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pick(option.value)}
                  className="relative z-10 flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12px] text-content"
                >
                  {option.icon ? (
                    <span className="grid size-4 shrink-0 place-items-center">
                      {option.icon}
                    </span>
                  ) : null}
                  <span className="min-w-0 flex-1 truncate">{option.label}</span>
                  {isSelected ? (
                    <Check aria-hidden className="size-3.5 shrink-0" strokeWidth={2.25} />
                  ) : null}
                </button>
              </Fragment>
            );
          })}
        </SlidingMenuList>
      </Popover>
    </div>
  );
}
