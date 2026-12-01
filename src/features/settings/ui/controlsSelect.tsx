import {
  Fragment,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import { Check, ChevronDown } from "../../../shared/ui/icons";
import { Popover } from "../../../shared/ui/Popover";
import { SlidingMenuList } from "../../../shared/ui/SlidingMenuList";
import { SettingDescription } from "./settingsContext";

/**
 * The select trigger and its listbox popover, including keyboard navigation
 * and grouped options.
 */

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
                  <span className="min-w-0 flex-1 truncate">
                    {option.label}
                  </span>
                  {isSelected ? (
                    <Check
                      aria-hidden
                      className="size-3.5 shrink-0"
                      strokeWidth={2.25}
                    />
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
