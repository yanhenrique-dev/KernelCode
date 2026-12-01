import { useEffect, useState } from "react";
import { RefreshCw } from "../../../shared/ui/icons";
import { useLocale } from "../../../shared/lib/locale";
import type { BackgroundShell } from "../model/backgroundShells";
import {
  commandRowMatches,
  commandRows,
  sessionCommandScope,
  type CommandRow,
} from "../model/commandRows";
import type { ShellHistoryEntry } from "../model/shellHistory";
import {
  loadClearedCommands,
  saveClearedCommands,
} from "../model/commandClears";
import {
  TasksPaneEmpty,
  TasksPaneFinishedSection,
  TasksPaneIdle,
  TasksPaneNoMatches,
  TasksPaneRunningSection,
} from "./TasksPaneSections";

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
          <TasksPaneEmpty
            historyEnabled={historyEnabled}
            historyLoading={historyLoading}
          />
        ) : noMatches ? (
          <TasksPaneNoMatches />
        ) : (
          <>
            {shownRunning.length > 0 ? (
              <TasksPaneRunningSection
                cwd={cwd}
                locale={locale}
                active={visible}
                rows={shownRunning}
                count={running.length}
                onRemove={onRemove}
              />
            ) : searching ? null : (
              <TasksPaneIdle
                finishedCount={finished.length}
                onShowFinished={() => setFinishedOpen(true)}
              />
            )}

            <TasksPaneFinishedSection
              cwd={cwd}
              locale={locale}
              active={visible}
              rows={shownFinished}
              count={finished.length}
              shownCount={shownFinished.length}
              searching={searching}
              visible={finishedVisible}
              onToggle={() => setFinishedOpen((value) => !value)}
              onClear={clearFinished}
              onRemove={onRemove}
            />
          </>
        )}
      </div>
    </div>
  );
}
