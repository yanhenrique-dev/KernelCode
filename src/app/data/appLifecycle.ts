import { invoke, isTauri } from "../../platform/tauri/invoke";
import {
  requestCloseConfirm,
  type CloseConfirmChoice,
} from "../model/closeConfirm";
import { confirmActionOrCancel } from "../../shared/lib/dialogs";
import { loadLocale, t as enT, type Translate } from "../../shared/lib/locale";

/** Lifecycle dialogs can run before React paints, so they resolve the locale imperatively. */
const trNow: Translate = (key, vars) => enT(loadLocale(), key, vars);
import {
  bindHarnessSession,
  forgetHarnessSession,
  isLiveHarness,
  reconcileHarnessSessions,
} from "../../integrations/harness/core/registry";
import { killAllChildren } from "../../integrations/harness/core/child";
import {
  hasInFlightSessions,
  inFlightRefs,
  isInFlightSession,
  markTurnInterrupted,
  quitWhileBusyMessage,
  stillRunningMessage,
  wasTurnInterrupted,
  workspaceFromResumed,
  type ResumedWorkspace,
} from "../../features/sessions/model/inFlight";
import {
  leafIds,
  type WorkspaceTab,
} from "../../features/workspace/model/layout";
import { killPty } from "../../platform/tauri/pty";
import {
  projectTerminalFileIds,
  type DockSide,
  type ProjectTerminalDock,
} from "../../features/projects/model/projectTerminal";
import {
  sessionWorkCwd,
  type Session,
} from "../../features/sessions/model/session";
import { sessionChildHarnesses } from "../../features/sessions/model/handoff";
import {
  getSession,
  listInFlightSessions,
  listSessionsByProject,
  loadWorkspaceSnapshot,
  replaceInFlightSessions,
  saveWorkspaceSnapshot,
  shouldPersistSession,
  upsertSession,
  type SessionSummary,
} from "../../features/sessions/data/sessionStore";
import {
  collectWorkspaceSnapshot,
  hydrateWorkspaceSnapshot,
  parseWorkspaceSnapshot,
} from "../../features/workspace/model/workspaceSnapshot";
import { loadWindowTransfer } from "../model/windowTransferBootstrap";
import type { WindowTransferPayload } from "../model/windowTransfer";
import {
  lastProjectPath,
  normalizeProjectPath,
  sameProjectPath,
} from "../../features/projects/model/recents";
import type { ProjectReturnMemory } from "../../features/projects/model/projectReturn";

export type { ResumedWorkspace };
export { hasInFlightSessions };

export type BootWorkspace = {
  windowTransfer: WindowTransferPayload | null;
  resumed: ResumedWorkspace | null;
  /** Sidebar rows listed before first paint, so the rail is not empty. */
  history: SessionSummary[];
  historyCwd: string | null;
};

let resumedPromise: Promise<ResumedWorkspace | null> | null = null;
let bootPromise: Promise<BootWorkspace> | null = null;
let quitting = false;
let quitDialogOpen = false;
let bootingResumed: ResumedWorkspace | null = null;
let liveWorkspace: {
  sessions: () => Session[];
  tabs: () => WorkspaceTab[];
  activeTabId: () => string;
  projectCwd: () => string;
  projectTerminals: () => ProjectTerminalDock[];
  projectReturnMemory: () => ProjectReturnMemory;
  lastDockSide: () => DockSide | null;
  keepTab?: (tab: WorkspaceTab) => boolean;
  flush: () => void;
} | null = null;

export function isAppQuitting(): boolean {
  return quitting;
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
  bootingResumed = null;
  return () => {
    if (liveWorkspace?.sessions === sessions) liveWorkspace = null;
  };
}

/**
 * Persist this window for a quit the coordinator has already confirmed.
 * Exiting is `confirm_quit`'s job, once every window has reported ready.
 */
export async function handleQuitRequested(): Promise<boolean> {
  if (liveWorkspace) {
    liveWorkspace.flush();
    quitting = true;
    try {
      await persistQuitState(
        liveWorkspace.sessions(),
        liveWorkspace.tabs(),
        liveWorkspace.activeTabId(),
        liveWorkspace.projectCwd(),
        liveWorkspace.projectReturnMemory(),
        "quit",
        liveWorkspace.projectTerminals(),
        liveWorkspace.lastDockSide() ?? undefined,
        liveWorkspace.keepTab,
      );
      return true;
    } catch {
      quitting = false;
      return false;
    }
  }
  const { resumed } = await loadBootWorkspace();
  const pending = resumed ?? bootingResumed;
  quitting = true;
  if (!pending) return true;
  try {
    await persistBootingResume(pending);
    return true;
  } catch {
    quitting = false;
    return false;
  }
}

/** Each window counts its own live turns; Rust sums them into one decision. */
export async function reportQuitPoll(id: number): Promise<void> {
  let inFlight = 0;
  if (liveWorkspace) {
    liveWorkspace.flush();
    // Every running turn, not just the resumable ones `inFlightRefs` keeps:
    // an Inbox Ask still counts as work nobody agreed to throw away.
    inFlight = liveWorkspace.sessions().filter(isInFlightSession).length;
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

/**
 * A quit that stopped part-way because another window could not save. This
 * window is staying open, so it must go back to persisting on unload.
 */
export function abortQuit(): void {
  quitting = false;
}

/** Confirm and stop this window's work without terminating other windows. */
export async function closeBusyWindow(): Promise<void> {
  if (!liveWorkspace) return;
  liveWorkspace.flush();
  await confirmAndCloseWindow(
    liveWorkspace.sessions(),
    liveWorkspace.tabs(),
    liveWorkspace.activeTabId(),
    liveWorkspace.projectCwd(),
    liveWorkspace.projectReturnMemory(),
    liveWorkspace.projectTerminals(),
    liveWorkspace.lastDockSide() ?? undefined,
  );
}

export function loadResumedWorkspace(): Promise<ResumedWorkspace | null> {
  if (!resumedPromise) resumedPromise = loadResumedWorkspaceOnce();
  return resumedPromise;
}

/** Transfer and restore run once; callers share the same promise. */
export function loadBootWorkspace(): Promise<BootWorkspace> {
  if (!bootPromise) {
    bootPromise = (async () => {
      const hintedCwd = lastProjectPath();
      const historyHint = listProjectHistory(hintedCwd);
      const windowTransfer = await loadWindowTransfer();
      if (windowTransfer) {
        const listed = await historyForCwd(
          windowTransfer.projectCwd,
          hintedCwd,
          historyHint,
        );
        return {
          windowTransfer,
          resumed: null,
          history: listed?.rows ?? [],
          historyCwd: listed?.cwd ?? null,
        };
      }
      const [resumed, hinted] = await Promise.all([
        loadResumedWorkspace(),
        historyHint,
      ]);
      const listed = await historyForCwd(
        resumed?.projectCwd ?? hintedCwd,
        hintedCwd,
        Promise.resolve(hinted),
      );
      return {
        windowTransfer: null,
        resumed,
        history: listed?.rows ?? [],
        historyCwd: listed?.cwd ?? null,
      };
    })();
  }
  return bootPromise;
}

async function listProjectHistory(
  cwd: string | null | undefined,
): Promise<{ cwd: string; rows: SessionSummary[] } | null> {
  if (!cwd || cwd === "~") return null;
  try {
    const rows = await listSessionsByProject(cwd);
    return { cwd: normalizeProjectPath(cwd), rows };
  } catch {
    return null;
  }
}

async function historyForCwd(
  cwd: string | null | undefined,
  hintedCwd: string | null | undefined,
  hinted: Promise<{ cwd: string; rows: SessionSummary[] } | null>,
): Promise<{ cwd: string; rows: SessionSummary[] } | null> {
  if (!cwd || cwd === "~") return null;
  if (hintedCwd && sameProjectPath(cwd, hintedCwd)) return hinted;
  return listProjectHistory(cwd);
}

async function loadResumedWorkspaceOnce(): Promise<ResumedWorkspace | null> {
  const [snapshotRaw, refs] = await Promise.all([
    loadWorkspaceSnapshot().catch(() => null),
    listInFlightSessions().catch(() => []),
  ]);
  const interrupted = new Set(refs.map((ref) => ref.sessionId));
  const snapshot = parseWorkspaceSnapshot(snapshotRaw);

  const ids = new Set<string>();
  if (snapshot) {
    for (const stub of snapshot.sessions) ids.add(stub.id);
    for (const tab of snapshot.tabs) {
      for (const id of leafIds(tab.layout)) ids.add(id);
    }
  }
  for (const ref of refs) ids.add(ref.sessionId);

  const loaded = new Map<string, Session>();
  await Promise.all(
    [...ids].map(async (id) => {
      const record = await getSession(id).catch(() => null);
      if (record) loaded.set(id, record);
    }),
  );

  await reconcileRestoredSessions(loaded, refs).catch(() => undefined);

  let workspace = snapshot
    ? hydrateWorkspaceSnapshot(snapshot, loaded, interrupted)
    : null;
  if (!workspace && refs.length > 0) {
    const sessions: Session[] = [];
    for (const ref of refs) {
      const record = loaded.get(ref.sessionId);
      if (!record) continue;
      sessions.push(markTurnInterrupted(record));
    }
    workspace = workspaceFromResumed(sessions);
  }

  bootingResumed = workspace;
  if (workspace) {
    await Promise.all(
      workspace.sessions
        // Idle transcripts already came from disk. Rewriting every open chat
        // here serialized/indexed the entire workspace before first paint.
        .filter(
          (session) =>
            interrupted.has(session.id) && shouldPersistSession(session),
        )
        .map((session) => upsertSession(session).catch(() => null)),
    );
  }
  return workspace;
}

/**
 * Startup reconciliation: compare restored in-flight bindings against the
 * service that is already running, without starting one. A proven miss (404)
 * strips the binding so the next send starts a fresh provider session; a
 * still-running daemon turn gets a visible notice instead of pretending
 * nothing runs. Anything unreachable keeps its binding — a cold service must
 * never look like data loss.
 */
async function reconcileRestoredSessions(
  loaded: Map<string, Session>,
  refs: ReadonlyArray<{ sessionId: string }>,
): Promise<void> {
  if (!isTauri() || refs.length === 0) return;
  const entries = refs.flatMap((ref) => {
    const record = loaded.get(ref.sessionId);
    if (!record?.providerSessionId?.trim()) return [];
    return [
      {
        harness: record.harness,
        sessionId: record.id,
        providerSessionId: record.providerSessionId,
        cwd: sessionWorkCwd(record),
      },
    ];
  });
  if (entries.length === 0) return;
  const results = await reconcileHarnessSessions(entries);
  for (const entry of entries) {
    const record = loaded.get(entry.sessionId);
    if (!record) continue;
    const result = results.get(entry.sessionId);
    if (!result) continue;
    if (result.state === "missing") {
      // The server no longer knows this session; a stale binding would turn
      // the next send into a silent context reset.
      const {
        providerSessionId: _stripped,
        providerAccountId: _cleared,
        ...rest
      } = record;
      loaded.set(entry.sessionId, rest);
    } else if (result.active) {
      loaded.set(entry.sessionId, {
        ...record,
        blocks: [
          ...record.blocks,
          {
            id: crypto.randomUUID(),
            role: "system",
            text: stillRunningMessage(),
          },
        ],
      });
    }
  }
}

export function bindResumedSessions(sessions: Session[]): void {
  for (const session of sessions) {
    if (
      session.worktreeRemoved ||
      !session.providerSessionId ||
      !isLiveHarness(session.harness)
    )
      continue;
    bindHarnessSession(
      session.harness,
      session.id,
      session.providerSessionId,
      sessionWorkCwd(session),
      session.providerAccountId,
      session.blocks,
    );
  }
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

export async function persistQuitState(
  sessions: Session[],
  tabs: WorkspaceTab[],
  activeTabId: string,
  projectCwd: string,
  memory: ProjectReturnMemory,
  mode: "quit" | "unload" = "quit",
  projectTerminals: ProjectTerminalDock[] = [],
  lastDockSide?: DockSide,
  keepTab?: (tab: WorkspaceTab) => boolean,
): Promise<void> {
  const refs = inFlightRefs(sessions, tabs);
  const interrupted = new Set(refs.map((ref) => ref.sessionId));
  // A quit ends the process, so a swallowed write is work that never comes
  // back: let it reject and let the caller call the quit off. An unload is a
  // reload, where best effort is enough and failing loudly helps nobody.
  const write = <T>(pending: Promise<T>): Promise<T | null> =>
    mode === "quit" ? pending : pending.catch(() => null);

  await Promise.all(
    sessions.map(async (session) => {
      if (!shouldPersistSession(session)) return;
      const payload = interrupted.has(session.id)
        ? markTurnInterrupted(session)
        : session;
      await write(upsertSession(payload));
    }),
  );
  await write(
    saveWorkspaceSnapshot(
      collectWorkspaceSnapshot(
        tabs,
        sessions,
        activeTabId,
        projectCwd,
        memory,
        projectTerminals,
        lastDockSide,
        keepTab,
      ),
    ),
  );
  // Vite/webview reload must not wipe a restored snapshot: those chats are idle
  // in this process until Continue runs.
  if (mode === "quit" || refs.length > 0) {
    await write(replaceInFlightSessions(refs));
  }
}

async function persistBootingResume(
  workspace: ResumedWorkspace,
): Promise<void> {
  // This is the quit path too: a swallowed write here would exit the process
  // with the restored workspace unsaved, so let it reject like mode="quit".
  await Promise.all(
    workspace.sessions
      .filter(shouldPersistSession)
      .map((session) => upsertSession(session)),
  );
  await saveWorkspaceSnapshot(
    collectWorkspaceSnapshot(
      workspace.tabs,
      workspace.sessions,
      workspace.activeTabId,
      workspace.projectCwd,
      workspace.projectReturnMemory ?? new Map(),
      workspace.projectTerminals ?? [],
      workspace.lastDockSide,
    ),
  );
  await replaceInFlightSessions(
    workspace.sessions.filter(wasTurnInterrupted).map((session) => ({
      sessionId: session.id,
      cwd: session.cwd,
    })),
  );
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
    quitting = true;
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
      quitting = false;
    }
  } finally {
    quitDialogOpen = false;
  }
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
