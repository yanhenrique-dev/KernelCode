import { invoke } from "../../platform/tauri/invoke";
import {
  requestCloseConfirm,
  type CloseConfirmChoice,
} from "../model/closeConfirm";
import { confirmActionOrCancel } from "../../shared/lib/dialogs";
import { loadLocale, t as enT, type Translate } from "../../shared/lib/locale";
import {
  inFlightRefs,
  isInFlightSession,
  quitWhileBusyMessage,
} from "../../features/sessions/model/inFlight";
import type { WorkspaceTab } from "../../features/workspace/model/layout";
import type {
  DockSide,
  ProjectTerminalDock,
} from "../../features/projects/model/projectTerminal";
import type { Session } from "../../features/sessions/model/session";
import type { ProjectReturnMemory } from "../../features/projects/model/projectReturn";
import { loadBootWorkspace, peekBootingResume } from "./appLifecycleBoot";
import {
  persistBootingResume,
  persistQuitState,
} from "./appLifecyclePersistence";
import {
  abortQuit,
  beginQuit,
  closeCurrentWindow,
  getLiveWorkspace,
  hideCurrentWindow,
  reapWindowRuntime,
} from "./appLifecycleRuntime";

/** Lifecycle dialogs can run before React paints, so they resolve the locale imperatively. */
const trNow: Translate = (key, vars) => enT(loadLocale(), key, vars);

let quitDialogOpen = false;

/**
 * Persist this window for a quit the coordinator has already confirmed.
 * Exiting is `confirm_quit`'s job, once every window has reported ready.
 */
export async function handleQuitRequested(): Promise<boolean> {
  const workspace = getLiveWorkspace();
  if (workspace) {
    workspace.flush();
    beginQuit();
    try {
      await persistQuitState(
        workspace.sessions(),
        workspace.tabs(),
        workspace.activeTabId(),
        workspace.projectCwd(),
        workspace.projectReturnMemory(),
        "quit",
        workspace.projectTerminals(),
        workspace.lastDockSide() ?? undefined,
        workspace.keepTab,
      );
      return true;
    } catch {
      abortQuit();
      return false;
    }
  }
  const { resumed } = await loadBootWorkspace();
  const pending = resumed ?? peekBootingResume();
  beginQuit();
  if (!pending) return true;
  try {
    await persistBootingResume(pending);
    return true;
  } catch {
    abortQuit();
    return false;
  }
}

/** Each window counts its own live turns; Rust sums them into one decision. */
export async function reportQuitPoll(id: number): Promise<void> {
  const workspace = getLiveWorkspace();
  let inFlight = 0;
  if (workspace) {
    workspace.flush();
    // Every running turn, not just the resumable ones `inFlightRefs` keeps:
    // an Inbox Ask still counts as work nobody agreed to throw away.
    inFlight = workspace.sessions().filter(isInFlightSession).length;
  }
  await invoke("quit_poll_reply", { id, inFlight }).catch(() => undefined);
}

/** The one quit dialog, shown by whichever window the coordinator picked. */
export async function askQuitConfirmation(
  id: number,
  inFlight: number,
): Promise<void> {
  let confirmed = false;
  if (!quitDialogOpen) {
    quitDialogOpen = true;
    try {
      confirmed = await confirmActionOrCancel(quitWhileBusyMessage(inFlight), {
        title: trNow("lifecycle.quit_title"),
        kind: "warning",
        okLabel: trNow("tray.quit"),
        cancelLabel: trNow("settings.common.cancel"),
      });
    } catch {
      confirmed = false;
    } finally {
      quitDialogOpen = false;
    }
  }
  await invoke("quit_decision", { id, confirmed }).catch(() => undefined);
}

export async function commitQuit(id: number): Promise<void> {
  const persisted = await handleQuitRequested();
  await invoke("quit_ready", { id, persisted }).catch(() => undefined);
}

/** Confirm and stop this window's work without terminating other windows. */
export async function closeBusyWindow(): Promise<void> {
  const workspace = getLiveWorkspace();
  if (!workspace) return;
  workspace.flush();
  await confirmAndCloseWindow(
    workspace.sessions(),
    workspace.tabs(),
    workspace.activeTabId(),
    workspace.projectCwd(),
    workspace.projectReturnMemory(),
    workspace.projectTerminals(),
    workspace.lastDockSide() ?? undefined,
  );
}

/**
 * The three-choice app dialog first; the shared DialogsHost confirm only when
 * no webview answered. DialogsHost is binary, so its "yes" means quit. If no
 * host is mounted either (React is unmounting), the confirm's watchdog resolves
 * "no": the window stays open instead of hanging on a dialog nobody can see.
 * No native OS confirmation remains on the close path.
 */
async function busyCloseChoice(
  message: string,
): Promise<CloseConfirmChoice | null> {
  const answer = await requestCloseConfirm(message);
  // The user answered: never put a second dialog on top of their answer.
  if (answer !== null) return answer === "cancel" ? null : answer;
  try {
    const ok = await confirmActionOrCancel(message, {
      title: trNow("lifecycle.close_title"),
      kind: "warning",
      okLabel: trNow("picker.window.close_window"),
      cancelLabel: trNow("settings.common.cancel"),
    });
    return ok ? "quit" : null;
  } catch {
    return null;
  }
}

async function confirmAndCloseWindow(
  sessions: Session[],
  tabs: WorkspaceTab[],
  activeTabId: string,
  projectCwd: string,
  memory: ProjectReturnMemory,
  projectTerminals: ProjectTerminalDock[] = [],
  lastDockSide?: DockSide,
): Promise<void> {
  if (quitDialogOpen) return;
  quitDialogOpen = true;
  try {
    const refs = inFlightRefs(sessions, tabs);
    if (refs.length > 0) {
      const choice = await busyCloseChoice(trNow("lifecycle.close_chats"));
      if (choice === null) return;
      if (choice === "background") {
        // Hiding keeps the webview and its harness children alive, so the
        // turn the user accidentally interrupted keeps running. Launching
        // KernelCode again shows the hidden window (single instance).
        await hideCurrentWindow();
        return;
      }
    }
    beginQuit();
    try {
      await persistQuitState(
        sessions,
        tabs,
        activeTabId,
        projectCwd,
        memory,
        "quit",
        projectTerminals,
        lastDockSide,
      );
      await reapWindowRuntime(sessions, tabs, projectTerminals, false);
      await closeCurrentWindow();
    } catch {
      abortQuit();
    }
  } finally {
    quitDialogOpen = false;
  }
}
