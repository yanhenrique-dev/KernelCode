import {
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from "react";
import { Pause, Play, Trash2, Zap } from "../../../shared/ui/icons";
import { useNow } from "../../../shared/lib/useNow";
import { formatElapsed } from "../../../shared/lib/duration";
import {
  getIntlLocale,
  useLocale,
  t as enT,
  type LocaleKey,
  type Translate,
} from "../../../shared/lib/locale";
import { IconButton } from "../../../shared/ui/IconButton";
import { PageHeader } from "./monoPanelParts";

const enTranslate: Translate = (key, vars) => enT("en", key, vars);
import { AgentMarkdown } from "../../sessions/ui/AgentMarkdown";
import {
  habitRunningSince,
  habitScheduleLabel,
  habitStarting,
  subscribeHabitsRunning,
  type Habit,
  type HabitRun,
} from "../model/monoHabits";

// Formatters are expensive to build and one is needed per run row, so keep a
// single set per locale instead of constructing them on every render.
type WhenFormats = {
  time: Intl.DateTimeFormat;
  recent: Intl.DateTimeFormat;
  older: Intl.DateTimeFormat;
};
const whenFormats = new Map<string, WhenFormats>();

function formatsFor(locale: string): WhenFormats {
  let formats = whenFormats.get(locale);
  if (!formats) {
    formats = {
      time: new Intl.DateTimeFormat(locale, {
        hour: "numeric",
        minute: "2-digit",
      }),
      recent: new Intl.DateTimeFormat(locale, {
        weekday: "short",
        hour: "numeric",
        minute: "2-digit",
      }),
      older: new Intl.DateTimeFormat(locale, {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      }),
    };
    whenFormats.set(locale, formats);
  }
  return formats;
}

export function when(
  at: number,
  tr: Translate = enTranslate,
  now = Date.now(),
  locale = getIntlLocale(),
): string {
  const date = new Date(at);
  const today = new Date(now);
  const formats = formatsFor(locale);
  if (date.toDateString() === today.toDateString())
    return tr("mono.habit.today_time", { time: formats.time.format(at) });
  return now - at < 6 * 24 * 60 * 60 * 1000
    ? formats.recent.format(at)
    : formats.older.format(at);
}

const OUTCOME: Record<
  HabitRun["outcome"],
  { labelKey: LocaleKey; dot: string }
> = {
  posted: {
    labelKey: "mono.habit.outcome_posted",
    dot: "bg-[var(--mono-color)]",
  },
  quiet: { labelKey: "mono.habit.outcome_quiet", dot: "bg-content/25" },
  failed: {
    labelKey: "mono.habit.outcome_failed",
    dot: "bg-red-500/70",
  },
};

/** One habit up close: what it does, when, and how its recent runs went. */
export function HabitPage({
  habit,
  color,
  cwd,
  onBack,
  onRunNow,
  onToggle,
  onRemove,
}: {
  habit: Habit;
  /** The Mono's color, for runs that reached the user. */
  color: string;
  cwd: string;
  onBack: () => void;
  onRunNow: () => void;
  onToggle: () => void;
  onRemove: () => void;
}) {
  const { t } = useLocale();
  const runningSince = useHabitRunning(habit.id);
  const starting = runningSince == null && habitStarting(habit);
  const runs = habit.runs ?? [];
  return (
    <div
      className="flex min-h-0 flex-1 flex-col"
      style={{ "--mono-color": color } as CSSProperties}
      data-habit-page={habit.id}
    >
      <PageHeader title={habit.name} onBack={onBack}>
        <IconButton
          label={
            runningSince != null
              ? t("mono.habit.already_running")
              : starting
                ? t("mono.habit.starting")
                : t("mono.habit.run_now")
          }
          disabled={runningSince != null || starting}
          onClick={onRunNow}
        >
          <Zap aria-hidden className="size-3.5" strokeWidth={1.75} />
        </IconButton>
        <IconButton
          label={habit.enabled ? t("mono.habit.pause") : t("mono.habit.resume")}
          onClick={onToggle}
        >
          {habit.enabled ? (
            <Pause aria-hidden className="size-3.5" strokeWidth={1.75} />
          ) : (
            <Play aria-hidden className="size-3.5" strokeWidth={1.75} />
          )}
        </IconButton>
        <IconButton label={t("transcript.remove_short")} onClick={onRemove}>
          <Trash2 aria-hidden className="size-3.5" strokeWidth={1.75} />
        </IconButton>
      </PageHeader>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-none">
        <dl className="flex flex-col gap-0.5 px-4 py-3 text-[12px]">
          <Row label={t("mono.habit.runs")}>
            {habit.enabled
              ? habitScheduleLabel(habit.schedule, t)
              : t("mono.habit.paused")}
          </Row>
          {starting ? (
            <Row label={t("mono.habit.next")}>
              {t("mono.habit.starting_ellipsis")}
            </Row>
          ) : habit.enabled ? (
            <Row label={t("mono.habit.next")}>
              {when(habit.nextRunAt, t)}
            </Row>
          ) : null}
        </dl>

        <Section title={t("mono.habit.what_it_does")}>
          <p className="whitespace-pre-wrap px-2 text-[12px] leading-5 text-content/75">
            {habit.instructions}
          </p>
        </Section>

        <Section title={t("mono.habit.recent_runs")}>
          {runningSince != null ? <RunningRow since={runningSince} /> : null}
          {runs.length === 0 && runningSince == null ? (
            <p className="px-2 py-3 text-[12px] text-content/40">
              {t("mono.habit.not_run_yet")}
            </p>
          ) : (
            <ul className="flex flex-col gap-px">
              {runs.map((run) => (
                <RunRow key={run.at} run={run} cwd={cwd} />
              ))}
            </ul>
          )}
        </Section>
      </div>
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-center">
      <dt className="flex h-7 items-center text-content/45">{label}</dt>
      <dd className="min-w-0 truncate text-content/85">{children}</dd>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-stroke px-2 pb-4 pt-3">
      <h4 className="px-2 pb-2 text-[11px] font-medium uppercase tracking-wide text-content/40">
        {title}
      </h4>
      {children}
    </section>
  );
}

/** When the habit's current run started, or undefined while it is idle. */
export function useHabitRunning(habitId: string): number | undefined {
  return useSyncExternalStore(subscribeHabitsRunning, () =>
    habitRunningSince(habitId),
  );
}

/** How long it has been running, ticking each second. */
export function RunningFor({ since }: { since: number }) {
  const now = useNow(1000);
  return <span className="tabular-nums">{formatElapsed(now - since)}</span>;
}

function RunningRow({ since }: { since: number }) {
  const { t } = useLocale();
  return (
    <div className="flex items-center gap-2.5 rounded-md px-2 py-2 text-[12px]">
      <span className="size-2 shrink-0 motion-safe:animate-pulse rounded-full bg-[var(--mono-color)]" />
      <span className="flex-1 text-content/85">
        {t("mono.habit.running_now")}
      </span>
      <span className="text-content/40">
        <RunningFor since={since} />
      </span>
    </div>
  );
}

function RunRow({ run, cwd }: { run: HabitRun; cwd: string }) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const detail = run.report ?? run.error;
  const outcome = OUTCOME[run.outcome];
  const expanded = open && !!detail;
  return (
    // An open run is one card: the row and its report share a background,
    // and the report starts where the outcome text does.
    <li className={`rounded-md ${expanded ? "bg-content/5" : ""}`}>
      <button
        type="button"
        disabled={!detail}
        aria-expanded={detail ? open : undefined}
        onClick={() => setOpen((value) => !value)}
        className={`flex w-full items-center gap-2.5 rounded-md px-2 py-2 text-left text-[12px] ${
          expanded ? "" : "enabled:hover:bg-content/5"
        }`}
      >
        <span className={`size-2 shrink-0 rounded-full ${outcome.dot}`} />
        <span className="min-w-0 flex-1 truncate text-content/85">
          {t(outcome.labelKey)}
        </span>
        <span className="shrink-0 tabular-nums text-content/40">
          {when(run.at, t)}
          {run.durationMs ? ` · ${formatElapsed(run.durationMs)}` : ""}
        </span>
      </button>
      {expanded ? (
        // 8px row padding + 8px dot + 10px gap: the outcome text's left edge.
        <div className="pb-3 pl-[26px] pr-3 text-[12px] leading-5 text-content/75">
          {run.report ? (
            <AgentMarkdown
              className="agent-chat-bubble-md mono-run-report"
              text={run.report}
              streaming={false}
              cwd={cwd}
            />
          ) : (
            <p className="whitespace-pre-wrap text-red-500/80">{run.error}</p>
          )}
        </div>
      ) : null}
    </li>
  );
}
