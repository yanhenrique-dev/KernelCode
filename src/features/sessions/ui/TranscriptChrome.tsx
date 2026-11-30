import {
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { ChevronRight, Pencil } from "../../../shared/ui/icons";
import { Shimmer } from "../../../shared/ui/Shimmer";
import {
  getIntlLocale,
  useLocale,
  type Locale,
  type Translate,
} from "../../../shared/lib/locale";
import type { MonoLook } from "../../monos/model/mono";
import { ProjectMascot } from "../../projects/ui/ProjectMascot";
import type { HarnessId } from "../model/session";
import { backgroundLabel } from "../model/transcriptTurns";
import type { ActivityPhaseKind } from "../model/transcriptActivity";
import { HarnessIcon } from "./HarnessIcon";
import { MonoSignaturePill } from "./MonoTurnHeader";
import { WorkingMark } from "./WorkingMark";
import { ActivityPhaseIcon } from "./TranscriptActivity";
import { TranscriptVisibility } from "./transcriptVisibility";
import { useElapsedFrom } from "./TranscriptActivity";
import { formatClockTime, formatWorkingDuration } from "./TranscriptTurnStatus";

// One separator per day, but a long transcript renders many on every commit.
// Keep the formatter per locale + shape instead of building it on each render.
const dayFormatters = new Map<string, Intl.DateTimeFormat>();

function dayFormatter(locale: Locale, withYear: boolean): Intl.DateTimeFormat {
  const resolved = getIntlLocale(locale);
  const key = `${resolved}:${withYear ? 1 : 0}`;
  let formatter = dayFormatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(resolved, {
      weekday: "short",
      month: "short",
      day: "numeric",
      ...(withYear ? { year: "numeric" } : {}),
    });
    dayFormatters.set(key, formatter);
  }
  return formatter;
}

export function dayStamp(
  at: number,
  t: Translate,
  locale: Locale,
  now = Date.now(),
): [string, string] {
  const date = new Date(at);
  const today = new Date(now);
  const yesterday = new Date(now);
  yesterday.setDate(today.getDate() - 1);
  const day =
    date.toDateString() === today.toDateString()
      ? t("transcript.today")
      : date.toDateString() === yesterday.toDateString()
        ? t("transcript.yesterday")
        : dayFormatter(
            locale,
            date.getFullYear() !== today.getFullYear(),
          ).format(at);
  return [day, formatClockTime(at)];
}

export function DaySeparator({ at }: { at: number }) {
  const { locale, t } = useLocale();
  const [day, time] = dayStamp(at, t, locale);
  return (
    <div
      role="separator"
      aria-label={`${day} ${time}`}
      data-day-separator
      className="flex items-center justify-center px-4 pb-3 pt-6 font-sans text-[12px]"
    >
      <span className="rounded-full bg-content/[0.07] px-3 py-1 leading-4">
        <span className="font-semibold text-content/75">{day}</span>{" "}
        <span className="text-content/45">{time}</span>
      </span>
    </div>
  );
}

/** Placeholder for private reasoning before the first assistant text arrives. */
export function InitialThinking({
  live,
  embedded = false,
}: {
  live: boolean;
  embedded?: boolean;
}) {
  const { t } = useLocale();
  return (
    <div
      className={`min-w-0 pt-3 pb-1 font-sans text-sm text-content/50 ${embedded ? "" : "px-4"}`}
    >
      {live ? (
        <Shimmer duration={1.6}>{t("transcript.thinking")}</Shimmer>
      ) : (
        t("transcript.thinking")
      )}
    </div>
  );
}

/**
 * The clock on a turn's fold line: how long the agent has been at it, or what
 * it is waiting on. The band that sweeps the text is sized off this element,
 * so it shrinks to the words — stretched across the row, the sweep spends its
 * time on empty space and the line just sits there looking dim.
 */
export function LiveFoldTitle({
  startedAt,
  paused,
  waitingLabel,
  background,
  modelName,
}: {
  startedAt?: number;
  paused: boolean;
  waitingLabel?: string;
  background?: string[];
  modelName?: string;
}) {
  const { t } = useLocale();
  const elapsedMs = useElapsedFrom(startedAt, paused);
  // Yielding with a command still going is not the end of the turn. The clock
  // keeps running and the line says what it is waiting on.
  const text = paused
    ? (waitingLabel ?? t("transcript.waiting_approval"))
    : background?.length
      ? `${formatWorkingDuration(elapsedMs, modelName, false, t)} · ${backgroundLabel(background, t)}`
      : formatWorkingDuration(elapsedMs, modelName, false, t);
  const shimmer = (
    <Shimmer className="min-w-0 truncate font-sans text-sm" duration={1}>
      {text}
    </Shimmer>
  );
  return background?.length ? (
    <span className="flex min-w-0" title={background.join("\n")}>
      {shimmer}
    </span>
  ) : (
    shimmer
  );
}

export function EditLastTurnButton({
  onEdit,
  editing = false,
}: {
  onEdit: () => void;
  editing?: boolean;
}) {
  const { t } = useLocale();
  const label = editing
    ? t("composer.cancel_edit")
    : t("transcript.edit_resend");
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={editing}
      onClick={(event) => {
        event.stopPropagation();
        onEdit();
      }}
      className={`rounded-md p-1 transition-[background-color,color] duration-150 focus-visible:ring-1 focus-visible:ring-accent ${
        editing
          ? "edit-last-turn-button"
          : "text-content/40 hover:bg-content/8 hover:text-content/70"
      }`}
    >
      <Pencil aria-hidden className="size-3.5" strokeWidth={1.75} />
    </button>
  );
}

export function WorkFoldLine({
  title,
  kind,
  harness,
  agentMascot,
  live = false,
  working = false,
  expandable,
  open,
  onToggle,
}: {
  title: ReactNode;
  kind: ActivityPhaseKind;
  harness?: HarnessId;
  agentMascot?: Pick<MonoLook, "mascot" | "color">;
  live?: boolean;
  /** The model is actively working, not waiting on the reader. */
  working?: boolean;
  expandable: boolean;
  open: boolean;
  onToggle: () => void;
}) {
  const { t } = useLocale();
  const icon = (
    <span aria-hidden className="relative flex size-3.5 shrink-0 items-center justify-center">
      {open ? (
        // Open, the chevron stays put: it is the way back, and hunting for it
        // under the cursor is no way to close what you opened.
        <ChevronRight
          className="size-3.5 rotate-90 text-content/45"
          strokeWidth={1.75}
        />
      ) : (
        <>
          {live && working ? (
            <WorkingMark
              harness={harness}
              className={`size-3.5 ${expandable ? "group-hover:opacity-0" : ""}`}
            />
          ) : agentMascot ? (
            <ProjectMascot
              project={agentMascot.mascot}
              name={agentMascot.mascot}
              color={agentMascot.color}
              className={`size-4 shrink-0 ${expandable ? "group-hover:opacity-0" : ""}`}
            />
          ) : harness ? (
            <HarnessIcon
              harness={harness}
              className={`size-3.5 shrink-0 ${expandable ? "group-hover:opacity-0" : ""}`}
            />
          ) : (
            <ActivityPhaseIcon
              kind={kind}
              className={expandable ? "group-hover:opacity-0" : ""}
            />
          )}
          {expandable ? (
            <ChevronRight
              className="absolute size-3.5 text-content/45 opacity-0 transition-opacity duration-200 group-hover:opacity-100"
              strokeWidth={1.75}
            />
          ) : null}
        </>
      )}
    </span>
  );
  // While the agent runs, the clock shimmers here rather than at the bottom,
  // which is now bare.
  const label = live ? (
    title
  ) : (
    <span className="min-w-0 flex-1 truncate font-sans text-sm text-content/50 transition-colors duration-200 group-hover:text-content/80">
      {title}
    </span>
  );
  // A settled Mono turn signs off in a pill, like the day separators.
  const content =
    agentMascot && !live ? (
      <MonoSignaturePill>
        {icon}
        {label}
      </MonoSignaturePill>
    ) : (
      <>
        {icon}
        {label}
      </>
    );
  const row = `flex w-full min-w-0 items-center gap-1.5 px-4 py-1 text-left${
    open ? " zen-fold-drop" : ""
  }`;

  if (!expandable) {
    return (
      <div
        className={`group ${row}`}
        role={live ? "status" : undefined}
        aria-live={live ? "polite" : undefined}
      >
        {content}
      </div>
    );
  }
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-label={open ? t("transcript.hide_work") : t("transcript.show_work")}
      aria-live={live ? "polite" : undefined}
      onClick={onToggle}
      className={`group ${row}`}
    >
      {content}
    </button>
  );
}

export function TranscriptContent({
  bottomAligned,
  busy,
  virtual,
  label,
  children,
}: {
  bottomAligned: boolean;
  busy: boolean;
  /** Virtua mounts turns as they scroll in; letting that count as "new"
   * would make a screen reader narrate the history while scrolling. */
  virtual: boolean;
  label: string;
  children: ReactNode;
}) {
  const logProps = {
    role: "log" as const,
    "aria-label": label,
    "aria-relevant": "additions" as const,
    "aria-busy": busy || undefined,
    // The measured path renders every turn, so additions mean new messages.
    // The virtual path announces completions through the live region instead.
    "aria-live": virtual ? ("off" as const) : ("polite" as const),
  };
  // The clip keeps the follow motion's in-flight offset out of scrollHeight.
  if (!bottomAligned) {
    return (
      <div
        data-transcript-column=""
        className="mx-auto w-full min-w-0 max-w-4xl overflow-clip"
      >
        <div
          data-transcript-content
          {...logProps}
          className="flex min-w-0 flex-col gap-1 pb-8"
        >
          {children}
        </div>
      </div>
    );
  }
  return (
    <div
      data-transcript-column=""
      className="mx-auto flex min-h-full w-full min-w-0 max-w-4xl flex-col justify-end overflow-clip pb-8"
    >
      <div
        data-transcript-content
        {...logProps}
        className="flex min-w-0 shrink-0 flex-col gap-1"
      >
        {children}
      </div>
    </div>
  );
}

/**
 * A Mono's emoji answer, on the corner of the message it answers. The top
 * left keeps it clear of the hover actions below.
 */
export function TurnRow({
  folded,
  children,
}: {
  folded: boolean;
  children: ReactNode | (() => ReactNode);
}) {
  const [foldState, setFoldState] = useState<
    "open" | "opening" | "closing" | "closed"
  >(folded ? "closed" : "open");
  // A fold that changes as the tab hides or comes back jumps to where it is
  // going: nobody watched the change, and opening one on return would push
  // the whole reply below it down the screen.
  const visible = useContext(TranscriptVisibility);
  const wasVisible = useRef(visible);

  useLayoutEffect(() => {
    const animate = visible && wasVisible.current;
    wasVisible.current = visible;
    setFoldState((current) => {
      if (folded) {
        if (current === "closed") return current;
        return animate ? "closing" : "closed";
      }
      if (current === "open") return current;
      return animate ? "opening" : "open";
    });
  }, [folded, visible]);

  useEffect(() => {
    if (foldState !== "opening" && foldState !== "closing") return;
    // Hidden tabs and reduced-motion styles may never fire animationend.
    const timer = window.setTimeout(() => {
      setFoldState(folded ? "closed" : "open");
    }, 350);
    return () => window.clearTimeout(timer);
  }, [foldState, folded]);

  if (folded && foldState === "closed") return null;

  return (
    // `inert` keeps folded work out of tab order and off the screen reader.
    <div
      className="zen-fold-item"
      data-fold-state={foldState}
      inert={folded}
      onAnimationEnd={(event) => {
        if (event.target !== event.currentTarget) return;
        setFoldState(folded ? "closed" : "open");
      }}
    >
      {/* Keep padding off the Grid item itself. Otherwise its 4px bottom
       * padding survives a 0fr track and every folded row leaves a gap. */}
      <div>
        <div className="pb-1">
          {typeof children === "function" ? children() : children}
        </div>
      </div>
    </div>
  );
}
