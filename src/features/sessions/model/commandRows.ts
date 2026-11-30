import {
  isShellRunning,
  shellSucceeded,
  type BackgroundShell,
} from "./backgroundShells";
import {
  shellHistoryRunning,
  shellHistorySucceeded,
  type ShellHistoryEntry,
} from "./shellHistory";

/** What a command row is doing, as the panel shows it. */
export type CommandState = "running" | "failed" | "done";

/** The status filter the panel applies. */
export type CommandFilter = "all" | CommandState;

/** One row of the commands panel, live or read back from the transcript. */
export type CommandRow = {
  /** Stable identity: the shell id for live rows, the call id for history. */
  key: string;
  command: string;
  state: CommandState;
  source: "live" | "history";
  /** Present on live rows. */
  shell?: BackgroundShell;
  /** Present on history rows. */
  entry?: ShellHistoryEntry;
  /** Output already known without asking the service. */
  output?: string;
  /** Provider call id, when the transcript knows this command. */
  callId?: string;
  at?: number;
};

function liveState(shell: BackgroundShell): CommandState {
  if (isShellRunning(shell)) return "running";
  return shellSucceeded(shell) ? "done" : "failed";
}

function historyState(entry: ShellHistoryEntry): CommandState {
  if (shellHistoryRunning(entry)) return "running";
  return shellHistorySucceeded(entry) ? "done" : "failed";
}

/**
 * Merges the running list with the transcript history, newest first. A command
 * present in both appears once, as the live row: the service still knows its
 * exit code, and the transcript only has the finished copy.
 *
 * The shell service lists commands per project directory, not per session, so
 * `sessionCommands` (the commands this session's transcript knows) keeps the
 * live list from showing another session's work. Null means "not read yet".
 */
export function commandRows(
  tasks: readonly BackgroundShell[],
  history: readonly ShellHistoryEntry[],
  sessionCommands: ReadonlySet<string> | null = null,
): CommandRow[] {
  const rows: CommandRow[] = [];
  // History arrives newest first. The live row borrows the newest transcript
  // copy of its command; keeping the first occurrence matters, or it would
  // show the oldest run's output and reveal the wrong block.
  const transcriptOutput = new Map<string, string>();
  const transcriptCallId = new Map<string, string>();
  for (const entry of history) {
    const command = entry.command.trim();
    if (!command) continue;
    const output = entry.output?.trim();
    if (output && !transcriptOutput.has(command))
      transcriptOutput.set(command, output);
    if (entry.id && !transcriptCallId.has(command))
      transcriptCallId.set(command, entry.id);
  }

  // Only the transcript entry the live row stands for is shadowed. Older runs
  // of the same command keep their rows, each with its own call id.
  const shadowed = new Set<string>();
  // The service can list the same command twice while both are running (a
  // retried run, an orphaned entry). Two identical rows are indistinguishable
  // in the panel, so one row speaks for both.
  const liveCommands = new Set<string>();
  for (const shell of tasks) {
    const command = shell.command.trim();
    if (sessionCommands && !sessionCommands.has(command)) continue;
    const state = liveState(shell);
    if (state === "running") {
      if (liveCommands.has(command)) continue;
      liveCommands.add(command);
    }
    const callId = transcriptCallId.get(command);
    if (callId) shadowed.add(callId);
    rows.push({
      key: shell.id,
      command: shell.command,
      state,
      source: "live",
      shell,
      ...(transcriptOutput.has(command)
        ? { output: transcriptOutput.get(command) }
        : {}),
      ...(callId ? { callId } : {}),
      ...(shell.startedAt !== undefined ? { at: shell.startedAt } : {}),
    });
  }

  for (const entry of history) {
    const command = entry.command.trim();
    if (!command || shadowed.has(entry.id)) continue;
    rows.push({
      key: entry.id,
      command: entry.command,
      state: historyState(entry),
      source: "history",
      entry,
      ...(entry.output ? { output: entry.output } : {}),
      callId: entry.id,
      ...(entry.at !== undefined ? { at: entry.at } : {}),
    });
  }

  return rows;
}

/**
 * The commands this session's transcript knows, used to keep the project-wide
 * shell list from showing another session's work. While a turn runs, the
 * transcript read lags behind a shell that just started, so applying the
 * filter then hid every running command; the live list is trusted instead.
 */
export function sessionCommandScope(
  history: readonly ShellHistoryEntry[],
  historyLoaded: boolean,
  busy: boolean,
): ReadonlySet<string> | null {
  if (!historyLoaded || busy) return null;
  return new Set(history.map((entry) => entry.command.trim()));
}

/** Whether a row survives the current filter. */
export function commandRowMatches(
  row: CommandRow,
  filter: CommandFilter,
  query: string,
): boolean {
  if (filter !== "all" && row.state !== filter) return false;
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  if (row.command.toLowerCase().includes(needle)) return true;
  return (row.output ?? "").toLowerCase().includes(needle);
}

export function filterCommandRows(
  rows: readonly CommandRow[],
  filter: CommandFilter,
  query: string,
): CommandRow[] {
  return rows.filter((row) => commandRowMatches(row, filter, query));
}

/** How many rows each filter would show. */
export function countCommandRows(
  rows: readonly CommandRow[],
): Record<CommandFilter, number> {
  const counts: Record<CommandFilter, number> = {
    all: rows.length,
    running: 0,
    failed: 0,
    done: 0,
  };
  for (const row of rows) counts[row.state]++;
  return counts;
}
