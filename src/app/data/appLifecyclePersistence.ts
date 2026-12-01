import {
  inFlightRefs,
  markTurnInterrupted,
  wasTurnInterrupted,
  type ResumedWorkspace,
} from "../../features/sessions/model/inFlight";
import type { WorkspaceTab } from "../../features/workspace/model/layout";
import type {
  DockSide,
  ProjectTerminalDock,
} from "../../features/projects/model/projectTerminal";
import type { Session } from "../../features/sessions/model/session";
import {
  replaceInFlightSessions,
  saveWorkspaceSnapshot,
  shouldPersistSession,
  upsertSession,
} from "../../features/sessions/data/sessionStore";
import { collectWorkspaceSnapshot } from "../../features/workspace/model/workspaceSnapshot";
import type { ProjectReturnMemory } from "../../features/projects/model/projectReturn";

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

export async function persistBootingResume(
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
