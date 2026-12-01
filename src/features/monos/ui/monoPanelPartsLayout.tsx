import {
  useLayoutEffect,
  useRef,
  type ReactNode,
  type TextareaHTMLAttributes,
} from "react";
import { ChevronLeft, type IconComponent } from "../../../shared/ui/icons";
import { IconButton } from "../../../shared/ui/IconButton";
import { useLocale } from "../../../shared/lib/locale";
import { playCue } from "../../settings/model/sounds";
import { Switch as SharedSwitch } from "../../../shared/ui/Switch";

/**
 * The top of a page in the Mono's panel: back, a title, and its actions.
 * Without `onBack` it heads a section of the settings dialog instead.
 */
export function PageHeader({
  title,
  onBack,
  children,
}: {
  title: ReactNode;
  onBack?: () => void;
  children?: ReactNode;
}) {
  const { t } = useLocale();
  return (
    // Same height as the panel's own header, so a page does not jump.
    <header
      className={`flex h-10 shrink-0 items-center gap-1 border-b border-stroke ${
        onBack ? "pl-2" : "pl-4"
      }`}
      style={{
        paddingRight: "calc(0.75rem + var(--mono-window-controls-width, 0px))",
      }}
      data-tauri-drag-region="deep"
    >
      {onBack ? (
        <IconButton label={t("shell.title.back")} onClick={onBack}>
          <ChevronLeft aria-hidden className="size-3.5" strokeWidth={1.75} />
        </IconButton>
      ) : null}
      <h3 className="min-w-0 flex-1 truncate text-[13px] font-medium text-content">
        {title}
      </h3>
      {children}
    </header>
  );
}

export function Section({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="border-t border-stroke px-2 pb-4 pt-3">
      <div className="flex items-center justify-between px-2 pb-2">
        <h4 className="text-[11px] font-medium uppercase tracking-wide text-content/40">
          {title}
        </h4>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Property({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-start text-[12px]">
      <dt className="flex h-7 items-center text-content/45">{label}</dt>
      <dd className="flex min-h-7 min-w-0 items-center text-content/85">
        {children}
      </dd>
    </div>
  );
}

/** A setting that is on or off: its name and what it does, then a switch. */
export function SwitchRow({
  label,
  description,
  on,
  onChange,
  disabled = false,
}: {
  label: string;
  /** Clamped to one line under the label; the full text is its tooltip. */
  description: string;
  on: boolean;
  onChange: (on: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div
      title={description}
      className={`flex items-center gap-3 px-3 py-2 ${disabled ? "opacity-40" : ""}`}
    >
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-[13px] leading-5 text-content/90">{label}</span>
        <span className="line-clamp-1 text-[12px] leading-5 text-content/40">
          {description}
        </span>
      </span>
      <SharedSwitch
        label={label}
        on={on}
        onChange={onChange}
        disabled={disabled}
        onToggle={() => playCue("switch")}
      />
    </div>
  );
}

export function Hint({ children }: { children: ReactNode }) {
  return (
    <p className="mt-2 px-2 text-[11px] leading-4 text-content/35">
      {children}
    </p>
  );
}

/** A textarea that grows with what is typed, scrolling past `maxHeight`. */
export function AutoTextarea({
  maxHeight = 320,
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement> & {
  value: string;
  maxHeight?: number;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, maxHeight)}px`;
    el.style.overflowY = el.scrollHeight > maxHeight ? "auto" : "hidden";
  }, [props.value, maxHeight]);
  return <textarea ref={ref} {...props} />;
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <p className="px-2 py-6 text-center text-[12px] text-content/45">
      {children}
    </p>
  );
}

/**
 * An empty tab: its icon over a line on how it fills, centered in the space
 * the list would take.
 */
export function EmptyState({
  icon: Icon,
  children,
}: {
  icon: IconComponent;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-full flex-col items-center justify-center gap-3 px-6 py-10 text-center">
      <Icon
        className="size-4.5 text-content/55"
        strokeWidth={1.75}
        aria-hidden
      />
      <p className="max-w-72 text-[12px] leading-4.5 text-content/55 text-balance">
        {children}
      </p>
    </div>
  );
}
