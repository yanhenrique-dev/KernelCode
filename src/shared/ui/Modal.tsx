import { NativePopupHost } from "./NativePopupHost";
import {
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { useDialogFocus } from "../hooks/useDialogFocus";
import { useLockOverscroll } from "../hooks/useLockOverscroll";
import { useLocale } from "../lib/locale";
import { LAYER } from "../lib/layers";
import { GlassBackdrop } from "./GlassBackdrop";
import { X } from "./icons";
import { InDialog } from "./Popover";
import { sharedUiCopy } from "./uiCopy";

export type ModalSize = "sm" | "md" | "lg";

const WIDTH: Record<ModalSize, string> = {
  sm: "w-[min(420px,calc(100vw-24px))]",
  md: "w-[min(560px,calc(100vw-24px))]",
  lg: "w-[min(880px,calc(100vw-24px))]",
};

/** How long the fade-out runs before the parent unmounts the dialog. */
const MODAL_EXIT_MS = 180;

export interface ModalProps {
  onClose: () => void;
  title: string;
  description?: string;
  size?: ModalSize;
  /** Keeps the accessible title while letting focused content own the visual hierarchy. */
  minimalHeader?: boolean;
  /** Hides the standard header close button for dialogs with their own exit. */
  hideClose?: boolean;
  /** Extra classes on the panel (fixed height, etc). */
  className?: string;
  /** The dialog is running its fade-out and should not accept more input. */
  closing?: boolean;
  /**
   * Receives `requestClose` so outside buttons can take the same fade-out path
   * as Escape and the scrim, instead of unmounting the dialog abruptly.
   */
  closeSignal?: { current: (() => void) | null };
  children: ReactNode;
}

export function ModalPanel({
  onClose,
  title,
  description,
  size = "md",
  minimalHeader = false,
  hideClose = false,
  className,
  closing = false,
  children,
}: ModalProps) {
  const popupHost = useContext(NativePopupHost);
  const { t } = useLocale();
  const copy = sharedUiCopy(t);
  const lockOverscroll = useLockOverscroll<HTMLDivElement>();
  const dialogRef = useRef<HTMLDivElement>(null);
  const uid = useId();
  const titleId = `${uid}-title`;
  const descriptionId = description ? `${uid}-desc` : undefined;
  useDialogFocus(dialogRef);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (
        event.key !== "Escape" ||
        event.defaultPrevented ||
        (event.target instanceof Element &&
          event.target.closest("[data-dialog-popover]")) ||
        // A popover open from its controls takes Escape first.
        document.querySelector("[data-dialog-popover]")
      )
        return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  return (
    <div
      className={
        popupHost
          ? "relative z-[1] w-full"
          : // No transform positioning: fractional translate(-50%) offsets plus
            // the opacity animation put the panel on a compositor layer that
            // gets resampled, blurring all its text. Grid centering paints at
            // device-pixel-aligned coordinates, which stays crisp.
            `pointer-events-auto ${WIDTH[size]}`
      }
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={minimalHeader ? title : undefined}
        aria-labelledby={minimalHeader ? undefined : titleId}
        aria-describedby={descriptionId}
        tabIndex={-1}
        onMouseDown={(event) => event.stopPropagation()}
        className={`relative isolate flex max-h-[calc(100dvh-32px)] flex-col overflow-hidden rounded-2xl border border-stroke shadow-2xl ${className ?? ""}`}
      >
        <GlassBackdrop className="modal-surface bg-background-base/95 dark:bg-background-base/95" />
        <div
          className={`modal-panel relative z-[1] flex min-h-0 flex-1 flex-col ${closing ? "modal-panel-out" : ""}`}
        >
          {minimalHeader && description ? (
            <p id={descriptionId} className="sr-only">
              {description}
            </p>
          ) : null}
          {!minimalHeader && (
            <header className="flex shrink-0 items-start gap-2 px-4 pt-3">
              <div className="min-w-0 flex-1 pt-0.5">
                <h2
                  id={titleId}
                  className="text-md font-semibold leading-tight tracking-tight text-content"
                >
                  {title}
                </h2>
                {description ? (
                  <p
                    id={descriptionId}
                    className="mt-0.5 truncate text-[12px] leading-snug text-content/50"
                  >
                    {description}
                  </p>
                ) : null}
              </div>
              {hideClose ? null : (
                <button
                  type="button"
                  aria-label={copy.close()}
                  // Out of the tab order: keyboard users close with Escape,
                  // and initial focus belongs to the dialog's first control,
                  // never to the button that would cancel a confirm.
                  tabIndex={-1}
                  onClick={onClose}
                  className="-mr-1 -mt-0.5 grid size-7 shrink-0 place-items-center rounded-md text-content/50 hover:bg-content/8 hover:text-content active:scale-[0.96] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  <X className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                </button>
              )}
            </header>
          )}
          {minimalHeader && !hideClose ? (
            <button
              type="button"
              aria-label={copy.close()}
              tabIndex={-1}
              onClick={onClose}
              className="absolute right-2 top-2 z-20 grid size-7 place-items-center rounded-md text-content/50 hover:bg-content/8 hover:text-content active:scale-[0.96] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <X className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
            </button>
          ) : null}
          <div
            ref={lockOverscroll}
            className="min-h-0 flex-1 overflow-y-auto overscroll-none"
          >
            <InDialog.Provider value>{children}</InDialog.Provider>
          </div>
        </div>
      </div>
    </div>
  );
}

export function Modal(props: ModalProps) {
  const { closeSignal, ...rest } = props;
  const host = useContext(NativePopupHost);
  // Every exit runs the fade-out first: the dialog stays mounted with the
  // *-out classes while the parent's onClose waits for the animation.
  const [closing, setClosing] = useState(false);
  const exitRef = useRef<number | undefined>(undefined);
  const onCloseRef = useRef(props.onClose);
  onCloseRef.current = props.onClose;
  const requestClose = useCallback(() => {
    if (exitRef.current !== undefined) return;
    setClosing(true);
    exitRef.current = window.setTimeout(() => {
      exitRef.current = undefined;
      setClosing(false);
      onCloseRef.current();
    }, MODAL_EXIT_MS);
  }, []);
  if (closeSignal) closeSignal.current = requestClose;
  useEffect(
    () => () => {
      if (exitRef.current !== undefined) window.clearTimeout(exitRef.current);
    },
    [],
  );
  const panel = (
    <ModalPanel {...rest} onClose={requestClose} closing={closing} />
  );
  if (host) return createPortal(panel, host);
  return createPortal(
    <div className="fixed inset-0" style={{ zIndex: LAYER.dialog }}>
      <div
        className={`modal-backdrop dialog-scrim absolute inset-0 z-0 bg-black/40 ${closing ? "modal-backdrop-out" : ""}`}
        onMouseDown={requestClose}
      />
      {/* Full-area centering layer: static box, pointer-events fall through to
          the scrim, and the panel itself is the interactive box again. */}
      <div className="pointer-events-none absolute inset-0 z-[1] grid place-items-center">
        {panel}
      </div>
    </div>,
    document.body,
  );
}

/* ------------------------------------------------------------------ *
 * Shared dialog pieces. Every Modal consumer composes its content from
 * these so padding, footers, errors and buttons stay one system.
 * ------------------------------------------------------------------ */

export interface ModalBodyProps {
  className?: string;
  children: ReactNode;
}

/** Content column: one side padding and gap rhythm for all dialogs. */
export function ModalBody({ className, children }: ModalBodyProps) {
  return (
    <div className={`flex flex-col gap-3.5 p-4 ${className ?? ""}`}>
      {children}
    </div>
  );
}

/**
 * Footer: hairline divider, right-aligned actions. Sticks to the bottom of
 * the panel while long content scrolls above it.
 */
export interface ModalFooterProps {
  className?: string;
  children: ReactNode;
}

export function ModalFooter({ className, children }: ModalFooterProps) {
  return (
    <div
      className={`sticky bottom-0 z-[1] flex shrink-0 items-center justify-end gap-2 border-t border-stroke bg-background-base/95 px-4 py-3 ${className ?? ""}`}
    >
      {children}
    </div>
  );
}

export interface ModalErrorProps {
  children: ReactNode;
}

/** The standard in-dialog error: alert role, tinted box, wrapped text. */
export function ModalError({ children }: ModalErrorProps) {
  return (
    <div
      role="alert"
      className="whitespace-pre-line rounded-md bg-red-500/10 px-3 py-2 text-[12px] leading-[1.5] text-red-400"
    >
      {children}
    </div>
  );
}

export interface ModalTargetCardProps {
  label: string;
  value: ReactNode;
  icon: ComponentType<{ className?: string }>;
}

/** What gets deleted / reset: the target named above a red-tinted card. */
export function ModalTargetCard({
  label,
  value,
  icon: Icon,
}: ModalTargetCardProps) {
  return (
    <div className="flex items-start gap-2.5 rounded-md border border-red-400/25 bg-red-500/8 px-3 py-2.5">
      <Icon className="mt-0.5 size-3.5 shrink-0 text-red-400" />
      <div className="min-w-0">
        <p className="text-[10.5px] uppercase tracking-wider text-red-400/90">
          {label}
        </p>
        <p className="mt-0.5 break-words text-[13px] font-semibold text-content">
          {value}
        </p>
      </div>
    </div>
  );
}

/* Shared button vocabulary. Plain strings so call sites compose them with
   loading spinners and extra spacing without a second component layer. */

export const modalButtonGhost =
  "rounded-md px-3 py-1.5 text-[12px] text-content/70 hover:bg-content/8 hover:text-content active:scale-[0.97] disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

export const modalButtonPrimary =
  "inline-flex items-center gap-1.5 rounded-md bg-content px-3 py-1.5 text-[12px] font-medium text-background-base hover:bg-content/85 active:scale-[0.97] disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

export const modalButtonSecondary =
  "inline-flex items-center gap-1.5 rounded-md bg-content/10 px-3 py-1.5 text-[12px] font-medium text-content hover:bg-content/15 active:scale-[0.97] disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

export const modalButtonDanger =
  "inline-flex items-center gap-1.5 rounded-md bg-red-500 px-3 py-1.5 text-[12px] font-medium text-white hover:bg-red-500/85 active:scale-[0.97] disabled:opacity-40 disabled:hover:bg-red-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";

/** Freeform text input on the dialog's base, one height for every dialog. */
export const modalInput =
  "h-9 rounded-md border border-content/10 bg-background-base px-2.5 text-[13px] text-content outline-none placeholder:text-content/35 focus:border-content/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50";
