import { useCallback, useEffect, useRef, useState } from "react";
import {
  getOpenCodeShell,
  listOpenCodeShells,
} from "../../../integrations/harness/providers/opencode/opencode";
import {
  isShellRunning,
  nextShellTasks,
  shellsToFinalize,
  type BackgroundShell,
} from "../model/backgroundShells";

const POLL_MS = 2_000;

/**
 * Watches the shell commands the agent left running for a project. The
 * provider only lists what is still running, so a command that disappears
 * gets one last read to keep its exit code and status in the panel.
 */
export function useBackgroundShells(
  cwd: string | null,
  enabled: boolean,
): {
  tasks: BackgroundShell[];
  unreachable: boolean;
  clearFinished: () => void;
  removeTask: (id: string) => void;
} {
  const [tasks, setTasks] = useState<BackgroundShell[]>([]);
  const [unreachable, setUnreachable] = useState(false);
  const tasksRef = useRef<BackgroundShell[]>([]);
  tasksRef.current = tasks;
  // A task stopped from the panel may still be listed for one more poll.
  const dismissedRef = useRef<Set<string>>(new Set());

  // A different project starts from an empty list; hiding the pane only pauses
  // the poll, so the rows stay where they are when it comes back.
  useEffect(() => {
    setTasks([]);
    setUnreachable(false);
    dismissedRef.current = new Set();
  }, [cwd]);

  useEffect(() => {
    if (!cwd || !enabled) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;

    const tick = async () => {
      try {
        const listed = await listOpenCodeShells({ cwd });
        if (cancelled) return;
        const running = listed.filter(
          (shell) => !dismissedRef.current.has(shell.id),
        );
        const missing = shellsToFinalize(tasksRef.current, running);
        const finished = await Promise.all(
          missing.map((id) =>
            getOpenCodeShell({ cwd, id }).catch(() => null),
          ),
        );
        if (cancelled) return;
        const settled = finished.filter(
          (shell): shell is BackgroundShell => shell !== null,
        );
        setTasks((previous) => nextShellTasks(previous, [...running, ...settled]));
        failures = 0;
        setUnreachable(false);
      } catch {
        failures = Math.min(5, failures + 1);
        if (!cancelled) setUnreachable(true);
      } finally {
        if (!cancelled) {
          timer = setTimeout(
            tick,
            failures ? Math.min(30_000, POLL_MS * 2 ** failures) : POLL_MS,
          );
        }
      }
    };

    void tick();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [cwd, enabled]);

  const clearFinished = useCallback(() => {
    setTasks((previous) => previous.filter(isShellRunning));
  }, []);

  const removeTask = useCallback((id: string) => {
    dismissedRef.current.add(id);
    setTasks((previous) => previous.filter((shell) => shell.id !== id));
  }, []);

  return { tasks, unreachable, clearFinished, removeTask };
}
