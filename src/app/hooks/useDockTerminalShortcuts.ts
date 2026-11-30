import { useCallback } from "react";
import {
  findProjectTerminal,
  focusedDockTerminalId,
  type ProjectTerminalDock,
} from "../../features/projects/model/projectTerminal";

type Options = {
  terminals: { current: ProjectTerminalDock[] };
  projectCwd: { current: string };
  dockFocused: { current: boolean };
  onNewTerminal: () => void;
  onNew: () => void;
  onCloseProjectTerminal: (fileId: string) => void;
  onClosePane: () => void;
};

/**
 * Which terminal the Ctrl+T / Ctrl+W shortcuts act on. Kept beside the other
 * tab and pane shortcut hooks; the refs are passed in so this hook owns no
 * state.
 */
export function useDockTerminalShortcuts({
  terminals,
  projectCwd,
  dockFocused,
  onNewTerminal,
  onNew,
  onCloseProjectTerminal,
  onClosePane,
}: Options) {
  const focusedDockTerminal = useCallback(() => {
    // Require DOM focus as well as the dock flag: the flag outlives clicks on
    // chrome that does not clear it, and the shortcuts must follow the keyboard.
    const dockHasFocus =
      dockFocused.current &&
      Boolean(document.activeElement?.closest("[data-project-terminal-dock]"));
    return focusedDockTerminalId(
      findProjectTerminal(terminals.current, projectCwd.current),
      dockHasFocus,
    );
  }, [terminals, projectCwd, dockFocused]);

  /** Ctrl+T: add a dock terminal while the dock has focus, else a tab. */
  const onNewFocused = useCallback(() => {
    if (focusedDockTerminal()) onNewTerminal();
    else onNew();
  }, [focusedDockTerminal, onNew, onNewTerminal]);

  /** Ctrl+W: close the focused dock terminal, else the focused pane. */
  const onCloseFocused = useCallback(() => {
    const fileId = focusedDockTerminal();
    if (fileId) onCloseProjectTerminal(fileId);
    else onClosePane();
  }, [focusedDockTerminal, onCloseProjectTerminal, onClosePane]);

  return { focusedDockTerminal, onNewFocused, onCloseFocused };
}
