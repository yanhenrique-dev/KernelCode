import { confirmAction } from "../../../shared/lib/dialogs";
import { t, loadLocale } from "../../../shared/lib/locale";
import type { FilePaneTab } from "../../workspace/model/layout";
import { getPtyStatus } from "../../../platform/tauri/pty";
import { terminalTabLabel } from "./terminalTab";

type RunningTerminal = {
  file: FilePaneTab;
  process: string;
};

async function runningTerminals(files: FilePaneTab[]): Promise<RunningTerminal[]> {
  // Status probes are independent Tauri calls; run them together and keep the
  // input order. A failed probe is ignored exactly as in the sequential form.
  const results = await Promise.all(
    files.map(async (file): Promise<RunningTerminal | null> => {
      if (!file.terminal) return null;
      try {
        const { foreground } = await getPtyStatus(file.id);
        const process = foreground?.trim();
        return process ? { file, process } : null;
      } catch {
        // PTY already gone — nothing to confirm.
        return null;
      }
    }),
  );
  return results.filter(
    (running): running is RunningTerminal => running !== null,
  );
}

/** Confirm closing one terminal when its foreground process is not the shell. */
export async function confirmCloseTerminal(file: FilePaneTab): Promise<boolean> {
  const running = await runningTerminals([file]);
  const [first] = running;
  if (!first) return true;
  const { process } = first;
  const label = terminalTabLabel(file);
  return confirmAction(
    t(loadLocale(), "terminal.close_running_confirm", {
      process,
      tab: label,
    }),
    { kind: "warning" },
  );
}

/** Confirm closing terminals that still have a foreground process. */
export async function confirmCloseTerminals(files: FilePaneTab[]): Promise<boolean> {
  const running = await runningTerminals(files);
  const [first] = running;
  if (!first) return true;
  if (running.length === 1) {
    const { file, process } = first;
    return confirmAction(
      t(loadLocale(), "terminal.close_running_confirm", {
        process,
        tab: terminalTabLabel(file),
      }),
      { kind: "warning" },
    );
  }
  const lines = running
    .map(({ file, process }) => `• ${terminalTabLabel(file)} (${process})`)
    .join("\n");
  return confirmAction(
    t(loadLocale(), "terminal.close_many_running_confirm", { list: lines }),
    { kind: "warning" },
  );
}
