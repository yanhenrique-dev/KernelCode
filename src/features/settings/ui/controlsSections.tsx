import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from "react";
import { ChevronDown, RotateCcw } from "../../../shared/ui/icons";
import {
  RevealedSetting,
  SettingDescription,
  settingDomId,
} from "./settingsContext";

/**
 * The card, group and row shells Settings pages are built from, plus the
 * reset affordance that sits in a section header.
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
      <SettingsCardOpen value={open}>{children}</SettingsCardOpen>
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
