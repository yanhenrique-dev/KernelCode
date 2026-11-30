import {
  findProjectTerminal,
  type ProjectTerminalDock,
} from "../../features/projects/model/projectTerminal";
import {
  listRunningTerminals,
  type RunningTerminal,
} from "../../features/terminal/model/terminalTab";
import {
  focusedFileTab,
  type FilePaneTab,
  type WorkspaceTab,
} from "../../features/workspace/model/layout";

/** Terminals with a foreground process, from the project dock and every tab. */
export function collectRunningTerminals({
  projectTerminals,
  projectCwd,
  tabs,
}: {
  projectTerminals: ProjectTerminalDock[];
  projectCwd: string;
  tabs: WorkspaceTab[];
}): RunningTerminal[] {
  const files: FilePaneTab[] = [];
  const dock = findProjectTerminal(projectTerminals, projectCwd);
  if (dock) files.push(...dock.pane.files);
  for (const tab of tabs) {
    for (const pane of tab.terminalPanes ?? []) {
      files.push(...pane.files);
    }
  }
  return listRunningTerminals(files);
}

/** Whether the running-terminal chip points at a visible dock pane or the
 * focused file of the active tab. */
export function isRunningTerminalOpen({
  runningTerminals,
  currentProjectDock,
  activeTab,
}: {
  runningTerminals: RunningTerminal[];
  currentProjectDock: ProjectTerminalDock | undefined;
  activeTab: WorkspaceTab | undefined;
}): boolean {
  const ids = new Set(runningTerminals.map((terminal) => terminal.id));
  if (
    currentProjectDock?.open &&
    currentProjectDock.pane.files.some((file) => ids.has(file.id))
  ) {
    return true;
  }
  const focused = activeTab ? focusedFileTab(activeTab) : undefined;
  return !!focused && ids.has(focused.id);
}
