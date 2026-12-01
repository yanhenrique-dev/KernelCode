import { invoke } from "../../platform/tauri/invoke";
import { forgetHarnessSession } from "../../integrations/harness/core/registry";
import { killAllChildren } from "../../integrations/harness/core/child";
import { sessionChildHarnesses } from "../../features/sessions/model/handoff";
import { killPty } from "../../platform/tauri/pty";
import {
  projectTerminalFileIds,
  type DockSide,
  type ProjectTerminalDock,
} from "../../features/projects/model/projectTerminal";
import type { Session } from "../../features/sessions/model/session";
import type { WorkspaceTab } from "../../features/workspace/model/layout";
import type { ProjectReturnMemory } from "../../features/projects/model/projectReturn";
import { confirmActionOrCancel } from "../../shared/lib/dialogs";
import { loadLocale, t as enT, type Translate } from "../../shared/lib/locale";
import { clearBootingResume } from "./appLifecycleBoot";

/** Lifecycle dialogs can run before React paints, so they resolve the locale imperatively. */
const trNow: Translate = (key, vars) => enT(loadLocale(), key, vars);

let quitting = false;
let liveWorkspace: LiveWorkspace | null = null;

export type LiveWorkspace = {
  sessions: () => Session[];
  tabs: () => WorkspaceTab[];
  activeTabId: () => string;
  projectCwd: () => string;
  projectTerminals: () => ProjectTerminalDock[];
  projectReturnMemory: () => ProjectReturnMemory;
  lastDockSide: () => DockSide | null;
  keepTab?: (tab: WorkspaceTab) => boolean;
  flush: () => void;
};

export function isAppQuitting(): boolean {
  return quitting;
}

/** The quit coordinator agreed to exit: unload must not undo the saved state. */
export function beginQuit(): void {
  quitting = true;
}

export function abortQuit(): void {
  quitting = false;
}

export function getLiveWorkspace(): LiveWorkspace | null {
  return liveWorkspace;
}

export function setQuitWorkspace(
  sessions: () => Session[],
  tabs: () => WorkspaceTab[],
  activeTabId: () => string,
  projectCwd: () => string,
  projectTerminals: () => ProjectTerminalDock[],
  projectReturnMemory: () => ProjectReturnMemory,
  flush: () => void,
  lastDockSide: () => DockSide | null = () => null,
  keepTab?: (tab: WorkspaceTab) => boolean,
): () => void {
  liveWorkspace = {
    sessions,
    tabs,
    activeTabId,
    projectCwd,
    projectTerminals,
    projectReturnMemory,
    lastDockSide,
    keepTab,
    flush,
  };
  clearBootingResume();
  return () => {
    if (liveWorkspace?.sessions === sessions) liveWorkspace = null;
  };
}

/** Hide the window without ending its turns; the process keeps running. */
export async function hideCurrentWindow(): Promise<void> {
  await invoke("hide_window");
}

export async function closeCurrentWindow(): Promise<void> {
  await invoke("destroy_window");
}

export async function confirmReload(
  hasUnsavedFiles: boolean,
): Promise<boolean> {
  if (!hasUnsavedFiles) return true;
  return confirmActionOrCancel(trNow("lifecycle.reload"), {
    title: trNow("lifecycle.reload_title"),
    kind: "warning",
    okLabel: trNow("shell.menu.reload"),
    cancelLabel: trNow("settings.common.cancel"),
  });
}

export async function reapWindowRuntime(
  sessions: Session[],
  tabs: WorkspaceTab[],
  projectTerminals: ProjectTerminalDock[] = [],
  includeAllChildren = true,
): Promise<void> {
  await Promise.all(
    sessions.map((session) =>
      Promise.all(
        sessionChildHarnesses(session).map((harness) =>
          forgetHarnessSession(harness, session.id),
        ),
      ),
    ),
  );
  await Promise.all(
    [...terminalFileIds(tabs), ...projectTerminalFileIds(projectTerminals)].map(
      (id) => killPty(id),
    ),
  );
  // Catalog probes, title generators, and usage scrapers are not session
  // children, but they are not this window's children either: this runs on
  // every unload, and another window may still be running a turn. Only a quit
  // may stop every harness in the process.
  if (includeAllChildren && isAppQuitting()) {
    await killAllChildren().catch(() => undefined);
  }
}

function terminalFileIds(tabs: WorkspaceTab[]): string[] {
  const ids: string[] = [];
  for (const tab of tabs) {
    for (const pane of [...tab.editorPanes, ...(tab.terminalPanes ?? [])]) {
      for (const file of pane.files) {
        if (file.terminal) ids.push(file.id);
      }
    }
  }
  return ids;
}
