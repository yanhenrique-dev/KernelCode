import { useEffect, useState } from "react";
import { ChevronDown, Square } from "../../../shared/ui/icons";
import { useLocale, type Translate } from "../../../shared/lib/locale";
import { formatElapsed } from "../../../shared/lib/duration";
import { stripAnsi } from "../../../shared/lib/ansi";
import { stopOpenCodeShell } from "../../../integrations/harness/providers/opencode/opencode";
import type { CommandRow } from "../model/commandRows";
import { requestRevealCommand } from "../model/revealCommand";
import {
  CopyCommandButton,
  ShellOutputPanel,
  useShellOutput,
} from "./TasksPaneOutput";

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
export function CommandRowView({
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
            <ShellOutputPanel output={output} loading={loading} />
          ) : null}
        </div>
      </div>
    </div>
  );
}
