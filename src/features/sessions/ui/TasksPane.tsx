import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Check,
  ChevronDown,
  Copy,
  RefreshCw,
  Square,
  Terminal,
} from "../../../shared/ui/icons";
import { useLocale, type Translate } from "../../../shared/lib/locale";
import { formatElapsed } from "../../../shared/lib/duration";
import { stripAnsi } from "../../../shared/lib/ansi";
import {
  readOpenCodeShellOutput,
  stopOpenCodeShell,
} from "../../../integrations/harness/providers/opencode/opencode";
import { copyText } from "../../../platform/tauri/clipboard";
import { isShellRunning, type BackgroundShell } from "../model/backgroundShells";
import {
  commandRowMatches,
  commandRows,
  sessionCommandScope,
  type CommandRow,
} from "../model/commandRows";
import { requestRevealCommand } from "../model/revealCommand";
import type { ShellHistoryEntry } from "../model/shellHistory";
import {
  loadClearedCommands,
  saveClearedCommands,
} from "../model/commandClears";

/** How much output a running task row loads when expanded. */
const OUTPUT_LIMIT = 12_000;
/** While a command runs, its output is read again this often. */
const OUTPUT_POLL_MS = 1_500;

/** "há 2 min" in the app's own language, without a key per unit. */
// One formatter per locale for every row of the task list; the original built
// a new one for each row on each render.
const relativeFormatters = new Map<string, Intl.RelativeTimeFormat>();

function relativeFormatter(locale: string): Intl.RelativeTimeFormat {
  let formatter = relativeFormatters.get(locale);
  if (!formatter) {
    formatter = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
    relativeFormatters.set(locale, formatter);
  }
  return formatter;
}

function relativeTime(
  at: number | undefined,
  now: number,
  locale: string,
): string | undefined {
  if (!at) return undefined;
  const seconds = Math.round((at - now) / 1000);
  const relative = relativeFormatter(locale);
  const magnitude = Math.abs(seconds);
  if (magnitude < 60) return relative.format(seconds, "second");
  if (magnitude < 3_600) return relative.format(Math.round(seconds / 60), "minute");
  if (magnitude < 86_400) return relative.format(Math.round(seconds / 3_600), "hour");
  return relative.format(Math.round(seconds / 86_400), "day");
}

/**
 * The output of a live command. A running command is read again every couple
 * of seconds, so the panel follows it instead of showing a stale snapshot.
 */
function useShellOutput(
  cwd: string,
  shell: BackgroundShell,
  fallback: string | undefined,
  expanded: boolean,
): { output: string | undefined; loading: boolean } {
  const [output, setOutput] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const live = isShellRunning(shell);

  useEffect(() => {
    if (!expanded) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const read = () => {
      void readOpenCodeShellOutput({ cwd, id: shell.id, limit: OUTPUT_LIMIT })
        .then((result) =>
          setOutput(result.output.trim() ? result.output : (fallback ?? "")),
        )
        .catch(() => setOutput((previous) => previous ?? fallback ?? ""))
        .finally(() => {
          if (cancelled) return;
          setLoading(false);
          if (live) timer = setTimeout(read, OUTPUT_POLL_MS);
        });
    };

    setLoading(true);
    read();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [cwd, shell.id, expanded, live, fallback]);

  return { output, loading };
}

/** A copy button for a block of output, with the copied feedback. */
function CopyOutputButton({ text }: { text: string }) {
  const { t } = useLocale();
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const copy = () => {
    void copyText(text)
      .then(() => {
        setCopied(true);
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => setCopied(false), 1_500);
      })
      .catch(() => {
        /* clipboard unavailable */
      });
  };

  return (
    <button
      type="button"
      onClick={copy}
      className="flex items-center gap-1 text-[10.5px] text-content/45 hover:text-content"
    >
      {copied ? <Check aria-hidden className="size-3" /> : <Copy aria-hidden className="size-3" />}
      {copied ? t("composer.shells_copied") : t("composer.shells_output_copy")}
    </button>
  );
}

/** The command itself, clamped until the row opens. */
function CommandText({ command, full }: { command: string; full: boolean }) {
  return (
    <div
      className={`font-mono text-[12px] leading-5 text-content/90 [overflow-wrap:anywhere] ${
        full ? "whitespace-pre-wrap" : "line-clamp-2"
      }`}
      title={command}
    >
      {command}
    </div>
  );
}

/** A copy button for the command line. */
function CopyCommandButton({ command }: { command: string }) {
  const { t } = useLocale();
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  return (
    <button
      type="button"
      title={t("composer.shells_copy")}
      aria-label={t("composer.shells_copy")}
      onClick={() => {
        void copyText(command)
          .then(() => {
            setCopied(true);
            if (timer.current) clearTimeout(timer.current);
            timer.current = setTimeout(() => setCopied(false), 1_500);
          })
          .catch(() => {
            /* clipboard unavailable */
          });
      }}
      className="grid size-5 shrink-0 place-items-center rounded text-content/30 hover:bg-content/8 hover:text-content"
    >
      {copied ? <Check aria-hidden className="size-3" /> : <Copy aria-hidden className="size-3" />}
    </button>
  );
}

function exitLabel(row: CommandRow, t: Translate): string {
  if (row.shell) {
    if (row.shell.status === "timeout") return t("composer.shells_timeout");
    if (row.shell.status === "killed") return t("composer.shells_killed");
    const exit = row.shell.exit;
    return exit == null ? t("composer.shells_completed") : `exit ${exit}`;
  }
  return row.state === "done"
    ? t("composer.shells_completed")
    : t("composer.shells_failed");
}

/** One command, whether the service still lists it or the transcript does. */
function CommandRowView({
  cwd,
  row,
  locale,
  active,
  autoOpen = false,
  onRemove,
}: {
  cwd: string;
  row: CommandRow;
  locale: string;
  /** False while the pane is hidden: the output poll pauses with it. */
  active: boolean;
  /** The newest running command opens its output on its own. */
  autoOpen?: boolean;
  onRemove: (id: string) => void;
}) {
  const { t } = useLocale();
  const live = row.state === "running";
  // A running command keeps its own clock, so an idle row never re-renders
  // with the pane's tick.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!live || !active) return;
    const timer = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, [live, active]);
  // A command that just started opens its output on its own, so the panel
  // shows what is happening without a click. Only the first one does: every
  // expanded live row reads its output again every 1.5 s.
  const [expanded, setExpanded] = useState(live && autoOpen);
  const [stopping, setStopping] = useState(false);
  const [stopError, setStopError] = useState("");
  const shellOutput = useShellOutput(
    cwd,
    row.shell ?? { id: "", command: "", status: "exited" },
    row.output,
    expanded && active && row.source === "live",
  );
  const rawOutput = row.source === "live" ? shellOutput.output : row.output;
  // Terminals render ANSI; this block is plain text and the copy action
  // should paste clean output, so strip the escape sequences first.
  const output = rawOutput === undefined ? undefined : stripAnsi(rawOutput);
  const loading = row.source === "live" && shellOutput.loading;
  const duration = row.shell?.startedAt
    ? formatElapsed((row.shell.completedAt ?? now) - row.shell.startedAt)
    : undefined;
  const finishedAt = row.shell?.completedAt ?? row.at;
  // A finished row's label only needs to be right when it paints; the pane
  // re-renders on the next poll or click.
  const when = relativeTime(finishedAt, live ? now : Date.now(), locale);

  const stop = () => {
    if (!row.shell) return;
    setStopping(true);
    setStopError("");
    void stopOpenCodeShell({ cwd, id: row.shell.id })
      .then(() => onRemove(row.shell?.id ?? ""))
      .catch(() => setStopError(t("composer.shells_stop_error")))
      .finally(() => setStopping(false));
  };

  const stateLabel = live ? t("composer.shells_running") : exitLabel(row, t);
  const pill = live
    ? "border-amber-300/30 bg-amber-300/10 text-amber-200"
    : row.state === "done"
      ? "border-emerald-400/25 bg-emerald-400/8 text-emerald-300/90"
      : "border-red-400/25 bg-red-400/8 text-red-300/90";
  const dot = live
    ? "animate-pulse bg-amber-300"
    : row.state === "done"
      ? "bg-emerald-400/80"
      : "bg-red-400/80";

  return (
    <div
      data-command-row
      className="border-b border-stroke/60 px-3 py-2 last:border-b-0"
    >
      <div className="flex items-start gap-2.5">
        <span
          aria-hidden="true"
          className={`mt-[7px] size-1.5 shrink-0 rounded-full ${dot}`}
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <CommandText command={row.command} full={expanded} />
            </div>
            <div className="flex shrink-0 items-center gap-1.5 pt-px">
              <span
                className={`rounded-full border px-1.5 py-px text-[10px] tabular-nums ${pill}`}
              >
                {stateLabel}
              </span>
              {duration ? (
                <span className="text-[10.5px] text-content/40 tabular-nums">
                  {duration}
                </span>
              ) : null}
              <button
                type="button"
                title={
                  expanded
                    ? t("composer.shells_hide_output")
                    : t("composer.shells_show_output")
                }
                aria-label={
                  expanded
                    ? t("composer.shells_hide_output")
                    : t("composer.shells_show_output")
                }
                aria-expanded={expanded}
                onClick={() => setExpanded((value) => !value)}
                className="grid size-5 place-items-center rounded text-content/35 hover:bg-content/8 hover:text-content"
              >
                <ChevronDown aria-hidden
                  className={`size-3.5 transition-transform ${expanded ? "rotate-180" : ""}`}
                />
              </button>
            </div>
          </div>
          <div className="mt-1 flex min-w-0 items-center gap-2 text-[10.5px] text-content/40">
            <CopyCommandButton command={row.command} />
            {live ? (
              <>
                <button
                  type="button"
                  disabled={stopping}
                  onClick={stop}
                  className="ml-auto flex shrink-0 items-center gap-1 text-red-400/80 hover:text-red-300 disabled:opacity-50"
                >
                  <Square aria-hidden className="size-2.5 fill-current" />
                  {stopping
                    ? t("composer.shells_stopping")
                    : t("composer.shells_stop")}
                </button>
              </>
            ) : (
              <>
                {when ? (
                  <span className="min-w-0 truncate">{when}</span>
                ) : null}
                <button
                  type="button"
                  onClick={() =>
                    requestRevealCommand({
                      ...(row.callId ? { callId: row.callId } : {}),
                      command: row.command,
                    })
                  }
                  className="ml-auto shrink-0 hover:text-content"
                >
                  {t("composer.shells_reveal")}
                </button>
              </>
            )}
          </div>
          {stopError ? (
            <p className="mt-1 text-[11px] text-red-400/80">{stopError}</p>
          ) : null}
          {expanded ? (
            <div className="mt-2 overflow-hidden rounded-lg border border-stroke bg-background-base/60">
              <div className="flex items-center gap-2 border-b border-stroke px-2.5 py-1 text-[10px] text-content/40">
                <span>{t("composer.shells_output")}</span>
                {output?.trim() ? (
                  <span className="ml-auto">
                    <CopyOutputButton text={output} />
                  </span>
                ) : null}
              </div>
              <pre className="max-h-60 overflow-auto overscroll-contain px-2.5 py-2 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-content/70">
                {loading
                  ? t("composer.shells_loading")
                  : output?.trim()
                    ? output
                    : t("composer.shells_output_empty")}
              </pre>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/** One section label, quiet enough to stay out of the rows' way. */
function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <div className="px-3 pt-2.5 pb-1 text-[10px] font-medium tracking-[0.08em] text-content/30 uppercase">
      {children}
    </div>
  );
}

/**
 * The commands the agent ran for this project. The pane opens on what is
 * running now; finished commands are history, kept behind their own section so
 * a long transcript never buries the live work.
 */
export function TasksPane({
  cwd,
  sessionId = "",
  tasks,
  history,
  historyLoading,
  historyLoaded,
  historyEnabled,
  busy = false,
  visible = true,
  unreachable,
  onClearFinished,
  onRemove,
  onRefreshHistory,
}: {
  cwd: string;
  /** Scopes the cleared rows so reopening the pane keeps them hidden. */
  sessionId?: string;
  tasks: BackgroundShell[];
  history: ShellHistoryEntry[];
  historyLoading: boolean;
  /** The transcript read succeeded; the live list can be scoped by it. */
  historyLoaded: boolean;
  historyEnabled: boolean;
  /** A turn is running: the transcript lags, so live rows are not scoped. */
  busy?: boolean;
  /** False while the pane is hidden: timers pause, state stays. */
  visible?: boolean;
  unreachable: boolean;
  onClearFinished: () => void;
  onRemove: (id: string) => void;
  onRefreshHistory: () => void;
}) {
  const { t, locale } = useLocale();
  const [query, setQuery] = useState("");
  const [finishedOpen, setFinishedOpen] = useState(false);
  // The transcript keeps finished commands forever, so clearing has to be
  // remembered. Keying by row id keeps a later run of the same command
  // visible: it arrives with its own shell id, never with this key.
  const [clearedKeys, setClearedKeys] = useState<ReadonlySet<string>>(() =>
    loadClearedCommands(sessionId),
  );
  useEffect(() => {
    setClearedKeys(loadClearedCommands(sessionId));
  }, [sessionId]);
  const sessionCommands = sessionCommandScope(history, historyLoaded, busy);
  const rows = commandRows(tasks, history, sessionCommands).filter(
    (row) => row.state === "running" || !clearedKeys.has(row.key),
  );
  const needle = query.trim().length > 0;
  // The model owns what a match is: command or the output already known.
  const matches = (row: CommandRow) => commandRowMatches(row, "all", query);
  const running = rows.filter((row) => row.state === "running");
  const finished = rows.filter((row) => row.state !== "running");
  const shownRunning = running.filter(matches);
  const shownFinished = finished.filter(matches);
  const searching = needle;
  // Typing always looks everywhere; the section itself opens on demand.
  const finishedVisible = searching || finishedOpen;

  const clearFinished = () => {
    setClearedKeys((previous) => {
      const next = new Set(previous);
      // A live row later reappears as its transcript copy; hide both
      // identities so the clear survives that handoff.
      for (const row of finished) {
        next.add(row.key);
        if (row.callId) next.add(row.callId);
      }
      saveClearedCommands(sessionId, next);
      return next;
    });
    onClearFinished();
  };

  const empty = rows.length === 0;
  const noMatches = searching && shownRunning.length === 0 && shownFinished.length === 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="flex shrink-0 items-center gap-1.5 border-b border-stroke px-2.5 py-2">
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t("composer.shells_filter_placeholder")}
          aria-label={t("composer.shells_filter_placeholder")}
          className="h-7 min-w-0 flex-1 rounded-md border border-stroke bg-content/[0.03] px-2 text-[11.5px] text-content outline-none placeholder:text-content/30 focus:border-content/25"
        />
        <button
          type="button"
          onClick={onRefreshHistory}
          title={t("composer.shells_refresh")}
          aria-label={t("composer.shells_refresh")}
          className="grid size-7 shrink-0 place-items-center rounded-md text-content/40 hover:bg-content/8 hover:text-content"
        >
          <RefreshCw aria-hidden className="size-3.5" />
        </button>
      </div>
      {unreachable ? (
        <p className="border-b border-stroke px-3 py-2 text-[11.5px] text-amber-300/80">
          {t("composer.shells_unreachable")}
        </p>
      ) : null}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {empty ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center text-content/35">
            <Terminal aria-hidden className="size-5" />
            <p className="text-[12px]">
              {!historyEnabled
                ? t("composer.shells_empty")
                : historyLoading
                  ? t("composer.shells_loading")
                  : t("composer.shells_history_empty")}
            </p>
          </div>
        ) : noMatches ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center text-content/35">
            <Terminal aria-hidden className="size-5" />
            <p className="text-[12px]">{t("composer.shells_no_match")}</p>
          </div>
        ) : (
          <>
            {shownRunning.length > 0 ? (
              <>
                <SectionLabel>
                  {t("commands.running_section", { count: running.length })}
                </SectionLabel>
                {shownRunning.map((row, index) => (
                  <CommandRowView
                    key={row.key}
                    cwd={cwd}
                    row={row}
                    locale={locale}
                    active={visible}
                    autoOpen={index === 0}
                    onRemove={onRemove}
                  />
                ))}
              </>
            ) : searching ? null : (
              <div className="px-3 py-3 text-[11.5px] leading-[1.5] text-content/40">
                <p>{t("commands.idle")}</p>
                {finished.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => setFinishedOpen(true)}
                    className="mt-1 text-[11px] text-accent hover:underline"
                  >
                    {t("commands.show_finished", { count: finished.length })}
                  </button>
                ) : null}
              </div>
            )}

            {finished.length > 0 ? (
              <div className="mt-1 border-t border-stroke/60">
                <div className="flex items-center gap-2 px-3 pt-2 pb-1">
                  <button
                    type="button"
                    aria-expanded={finishedVisible}
                    onClick={() => setFinishedOpen((value) => !value)}
                    className="flex min-w-0 items-center gap-1 text-[10px] font-medium tracking-[0.08em] text-content/30 uppercase hover:text-content/60"
                  >
                    <ChevronDown aria-hidden
                      className={`size-3 transition-transform ${
                        finishedVisible ? "rotate-180" : "-rotate-90"
                      }`}
                    />
                    {t("commands.finished_section", {
                      count: searching ? shownFinished.length : finished.length,
                    })}
                  </button>
                  {finishedVisible ? (
                    <button
                      type="button"
                      onClick={clearFinished}
                      className="ml-auto shrink-0 rounded px-1.5 py-0.5 text-[10.5px] text-content/40 hover:bg-content/8 hover:text-content"
                    >
                      {t("composer.shells_clear")}
                    </button>
                  ) : null}
                </div>
                {finishedVisible
                  ? shownFinished.map((row) => (
                      <CommandRowView
                        key={row.key}
                        cwd={cwd}
                        row={row}
                        locale={locale}
                        active={visible}
                        onRemove={onRemove}
                      />
                    ))
                  : null}
              </div>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
