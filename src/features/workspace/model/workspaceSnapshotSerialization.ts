import { reconcileProjectReturn } from "../../projects/model/projectReturn";
import {
  isDockSide,
  type ProjectTerminalDock,
} from "../../projects/model/projectTerminal";
import {
  markTurnInterrupted,
  type ResumedWorkspace,
} from "../../sessions/model/inFlight";
import {
  DEFAULT_RUNTIME_MODE,
  type Session,
} from "../../sessions/model/session";
import { leafIds, newTab, type WorkspaceTab } from "./layout";
import {
  parseProjectReturnTargets,
  withProjectReturnTargets,
  withoutInboxSessions,
} from "./workspaceSnapshotNormalize";
import { sanitizeStub, sessionFromStub } from "./workspaceSnapshotSessions";
import {
  sanitizeProjectTerminal,
  sanitizeTab,
} from "./workspaceSnapshotTabs";
import type {
  WorkspaceSessionStub,
  WorkspaceSnapshot,
} from "./workspaceSnapshotTypes";

export function parseWorkspaceSnapshot(
  raw: unknown,
): WorkspaceSnapshot | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as {
    tabs?: unknown;
    sessions?: unknown;
    activeTabId?: unknown;
    projectCwd?: unknown;
    projectTerminals?: unknown;
    projectReturnTargets?: unknown;
    lastDockSide?: unknown;
  };
  if (!Array.isArray(value.tabs) || typeof value.activeTabId !== "string") {
    return null;
  }
  const tabs = value.tabs
    .map(sanitizeTab)
    .filter((tab): tab is WorkspaceTab => tab != null);
  if (tabs.length === 0) return null;
  const sessions = Array.isArray(value.sessions)
    ? value.sessions
        .map(sanitizeStub)
        .filter((stub): stub is WorkspaceSessionStub => stub != null)
    : [];
  const activeTabId = tabs.some((tab) => tab.id === value.activeTabId)
    ? value.activeTabId
    : tabs[0].id;
  const projectCwd =
    typeof value.projectCwd === "string" && value.projectCwd.trim()
      ? value.projectCwd.trim()
      : "~";
  const projectTerminals = Array.isArray(value.projectTerminals)
    ? value.projectTerminals
        .map(sanitizeProjectTerminal)
        .filter((dock): dock is ProjectTerminalDock => dock != null)
    : [];
  const lastDockSide = isDockSide(value.lastDockSide)
    ? value.lastDockSide
    : undefined;
  const snapshot = withoutInboxSessions({
    tabs,
    sessions,
    activeTabId,
    projectCwd,
    projectTerminals,
    lastDockSide,
  });
  return snapshot.tabs.length > 0
    ? withProjectReturnTargets(
        snapshot,
        parseProjectReturnTargets(value.projectReturnTargets),
      )
    : null;
}

export function workspaceSnapshotKey(snapshot: WorkspaceSnapshot): string {
  return JSON.stringify(snapshot);
}

/**
 * Reopen the saved tabs/panes. Transcripts come from `loaded` when the
 * session was persisted; blank tabs fall back to the stub.
 */
export function hydrateWorkspaceSnapshot(
  snapshot: WorkspaceSnapshot,
  loaded: Map<string, Session>,
  interruptedIds: ReadonlySet<string> = new Set(),
): ResumedWorkspace | null {
  const parsed = parseWorkspaceSnapshot(snapshot);
  if (!parsed) return null;

  const paneIds = new Set<string>();
  for (const tab of parsed.tabs) {
    for (const pane of [...tab.editorPanes, ...(tab.terminalPanes ?? [])]) {
      paneIds.add(pane.id);
    }
  }

  const stubs = new Map(parsed.sessions.map((stub) => [stub.id, stub]));
  const sessions = new Map<string, Session>();

  const take = (id: string): Session | null => {
    const existing = sessions.get(id);
    if (existing) return existing;
    const record = loaded.get(id);
    const stub = stubs.get(id);
    const base = record ?? (stub ? sessionFromStub(stub) : null);
    if (!base || base.inboxAsk) return null;
    const next = interruptedIds.has(id)
      ? markTurnInterrupted(base)
      : { ...base, busy: false };
    sessions.set(id, next);
    return next;
  };

  for (const stub of parsed.sessions) take(stub.id);

  const tabs: WorkspaceTab[] = [];
  for (const tab of parsed.tabs) {
    for (const id of leafIds(tab.layout)) {
      if (paneIds.has(id) || take(id)) continue;
      sessions.set(
        id,
        sessionFromStub({
          id,
          cwd: parsed.projectCwd,
          harness: "opencode",
          model: "",
          modelSettings: {},
          runtimeMode: DEFAULT_RUNTIME_MODE,
          title: "",
        }),
      );
    }
    tabs.push(tab);
  }

  for (const id of interruptedIds) {
    const session = take(id);
    if (!session || session.inboxAsk) continue;
    if (tabs.some((tab) => leafIds(tab.layout).includes(id))) continue;
    tabs.push(newTab(id));
  }

  if (tabs.length === 0) return null;
  const activeTabId = tabs.some((tab) => tab.id === parsed.activeTabId)
    ? parsed.activeTabId
    : tabs[0].id;
  const projectCwd =
    parsed.projectCwd !== "~"
      ? parsed.projectCwd
      : (sessions.values().next().value?.cwd ?? "~");

  return {
    tabs,
    sessions: [...sessions.values()],
    activeTabId,
    projectCwd,
    projectTerminals: parsed.projectTerminals,
    projectReturnMemory: reconcileProjectReturn({
      memory: parseProjectReturnTargets(parsed.projectReturnTargets),
      tabs,
      sessions: [...sessions.values()],
      activeTabId,
    }),
    lastDockSide: parsed.lastDockSide,
  };
}
