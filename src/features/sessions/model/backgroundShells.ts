import type { OpenCodeShell } from "../../../integrations/harness/providers/opencode/opencodeClient";

export type BackgroundShell = OpenCodeShell;

/** How many finished commands the panel keeps after they exit. */
export const BACKGROUND_SHELL_LIMIT = 20;

export function isShellRunning(shell: BackgroundShell): boolean {
  return shell.status === "running";
}

export function shellSucceeded(shell: BackgroundShell): boolean {
  return shell.status === "exited" && (shell.exit ?? 0) === 0;
}

/**
 * Folds a fresh list of running commands into the ones already shown. A
 * command that leaves the running list keeps its last row until the caller
 * asks the server for its exit status.
 */
/** What the panel shows of a shell, without its object identity. */
function shellSignature(shell: BackgroundShell): string {
  return `${shell.id}\u0000${shell.status}\u0000${shell.exit ?? ""}\u0000${
    shell.startedAt ?? ""
  }\u0000${shell.completedAt ?? ""}`;
}

export function nextShellTasks(
  previous: BackgroundShell[],
  running: BackgroundShell[],
): BackgroundShell[] {
  const byId = new Map(previous.map((shell) => [shell.id, shell]));
  for (const shell of running) byId.set(shell.id, shell);
  const next = [...byId.values()]
    .sort((a, b) => {
      const ar = isShellRunning(a) ? 1 : 0;
      const br = isShellRunning(b) ? 1 : 0;
      if (ar !== br) return br - ar;
      return (b.startedAt ?? 0) - (a.startedAt ?? 0);
    })
    .slice(0, BACKGROUND_SHELL_LIMIT);
  // Each poll fetches fresh objects even when nothing moved. Keeping the old
  // array lets the pane skip the render entirely on an idle project.
  if (
    next.length === previous.length &&
    next.every(
      (shell, index) => shellSignature(shell) === shellSignature(previous[index]),
    )
  ) {
    return previous;
  }
  return next;
}

/** The ids that were running before and are gone from the running list. */
export function shellsToFinalize(
  previous: BackgroundShell[],
  running: BackgroundShell[],
): string[] {
  const runningIds = new Set(running.map((shell) => shell.id));
  return previous
    .filter((shell) => isShellRunning(shell) && !runningIds.has(shell.id))
    .map((shell) => shell.id);
}
