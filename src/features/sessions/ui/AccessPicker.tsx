import { ChevronDown, Lock, Shield } from "../../../shared/ui/icons";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import {
  RUNTIME_MODE_HINT_KEYS,
  RUNTIME_MODE_KEYS,
  RUNTIME_MODES,
  type RuntimeMode,
} from "../model/session";
import { Popover } from "../../../shared/ui/Popover";
import { useLocale } from "../../../shared/lib/locale";

type Props = {
  value: RuntimeMode;
  onChange: (mode: RuntimeMode) => void;
  onClose?: () => void;
  busy?: boolean;
  side?: "top" | "bottom";
  variant?: "pill" | "plain";
};

const MENU_WIDTH = 288;

const ICONS: Record<RuntimeMode, typeof Lock> = {
  supervised: Lock,
  "full-access": Shield,
};

function modeIndex(mode: RuntimeMode): number {
  return Math.max(0, RUNTIME_MODES.indexOf(mode));
}

export function AccessPicker({
  value,
  onChange,
  onClose,
  busy = false,
  side = "top",
  variant = "pill",
}: Props) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(() => modeIndex(value));
  const root = useRef<HTMLDivElement>(null);
  const itemRefs = useRef(new Map<RuntimeMode, HTMLButtonElement>());
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const Icon = ICONS[value];
  // One highlight behind the list that slides between items as the active
  // option moves (hover or arrow keys), instead of each option getting and
  // losing its own background.
  const [slide, setSlide] = useState<{ top: number; height: number } | null>(
    null,
  );

  const dismiss = (restore: boolean) => {
    setOpen(false);
    if (restore) onCloseRef.current?.();
  };

  useEffect(() => {
    if (!open) return;
    setActive(modeIndex(value));
  }, [open, value]);

  useLayoutEffect(() => {
    if (!open) return;
    const mode = RUNTIME_MODES[active];
    const el = mode ? itemRefs.current.get(mode) : undefined;
    if (!el) {
      setSlide(null);
      return;
    }
    const top = el.offsetTop;
    const height = el.offsetHeight;
    setSlide((prev) =>
      prev && prev.top === top && prev.height === height ? prev : { top, height },
    );
  }, [open, active, busy]);

  const pick = (mode: RuntimeMode) => {
    onChange(mode);
    dismiss(true);
  };

  const onMenuKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(RUNTIME_MODES.length - 1, i + 1));
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      const mode = RUNTIME_MODES[active];
      if (mode) pick(mode);
    }
  };

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        data-access-picker-trigger
        title={
          busy
            ? t("picker.access.applies_next_turn", {
                hint: t(RUNTIME_MODE_HINT_KEYS[value]),
              })
            : t(RUNTIME_MODE_HINT_KEYS[value])
        }
        aria-label={t(RUNTIME_MODE_KEYS[value])}
        aria-expanded={open}
        aria-haspopup="listbox"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          if (open) {
            dismiss(true);
            return;
          }
          setOpen(true);
        }}
        className={
          variant === "plain"
            ? `-mx-1.5 flex h-7 max-w-60 items-center gap-2 rounded-md px-1.5 text-[12px] text-content/85 ${
                open ? "bg-content/8" : "hover:bg-content/6"
              }`
            : `flex h-6.5 max-w-60 items-center gap-1 rounded-md px-1.5 ${
                open
                  ? "bg-toolbar-control text-content"
                  : "bg-toolbar-control text-content hover:bg-toolbar-control-hover"
              }`
        }
      >
        <Icon
          aria-hidden
          className={`size-3.5 shrink-0 ${value === "full-access" ? "text-amber-400/90" : ""}`}
          strokeWidth={1.75}
        />
        <span
          className={`min-w-0 truncate ${
            variant === "plain" ? "" : "text-[11px]"
          }`}
        >
          {t(RUNTIME_MODE_KEYS[value])}
        </span>
        <ChevronDown
          aria-hidden
          className={`size-3 shrink-0 text-content/50 transition-transform duration-150 motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
          strokeWidth={1.75}
        />
      </button>
      <Popover
        open={open}
        anchor={root}
        side={side}
        width={MENU_WIDTH}
        autoFocus
        onDismiss={(reason) => dismiss(reason === "escape")}
        role="listbox"
        aria-label={t("picker.access")}
        data-access-picker
        tabIndex={-1}
        onKeyDown={onMenuKey}
        className="relative p-1"
      >
        {slide ? (
          <span
            aria-hidden
            data-access-slide
            data-mode={RUNTIME_MODES[active]}
            className="pointer-events-none absolute inset-x-1 top-0 rounded-lg bg-selection transition-transform duration-[160ms] ease-[var(--motion-ease-out)]"
            style={{
              transform: `translateY(${slide.top}px)`,
              height: slide.height,
            }}
          />
        ) : null}
        {RUNTIME_MODES.map((mode, index) => {
          const ModeIcon = ICONS[mode];
          const selected = mode === value;
          return (
            <button
              key={mode}
              type="button"
              role="option"
              aria-selected={selected}
              ref={(el) => {
                if (el) itemRefs.current.set(mode, el);
                else itemRefs.current.delete(mode);
              }}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setActive(index)}
              onClick={() => pick(mode)}
              className="relative flex w-full items-start gap-2.5 rounded-lg px-2 py-2 text-left"
            >
              <ModeIcon
                aria-hidden
                className={`mt-0.5 size-3.5 shrink-0 ${mode === "full-access" ? "text-amber-400/90" : "text-content/70"}`}
                strokeWidth={1.75}
              />
              <span className="min-w-0">
                <span className="block text-[13px] font-medium leading-5">
                  {t(RUNTIME_MODE_KEYS[mode])}
                </span>
                <span className="mt-0.5 block text-[11px] leading-4 text-content/50">
                  {t(RUNTIME_MODE_HINT_KEYS[mode])}
                </span>
              </span>
            </button>
          );
        })}
        {busy ? (
          <p className="px-2 py-1.5 text-[11px] leading-4 text-content/50">
            {t("picker.access.busy_hint")}
          </p>
        ) : null}
      </Popover>
    </div>
  );
}
