import { focusedFileTab, leafIds, type WorkspaceTab } from "./layout";
import { projectName } from "../../../shared/lib/paths";
import { sameProjectPath } from "../../projects/model/recents";
import { sessionWorkCwd, type Session } from "../../sessions/model/session";

/**
 * Read-only tab queries: the working copy a tab belongs to, its project, and
 * which open tab already owns a session or a project path.
 */

/** First session for each id, so a repeated id cannot change tab ownership. */
function sessionsById<T extends { id: string }>(
  sessions: readonly T[],
): Map<string, T> {
  const byId = new Map<string, T>();
  for (const session of sessions) {
    if (!byId.has(session.id)) byId.set(session.id, session);
  }
  return byId;
}

export function workspaceTabCwd(
  tab: WorkspaceTab,
  sessions: readonly Pick<Session, "id" | "cwd">[],
): string | null {
  const byId = sessionsById(sessions);
  for (const id of leafIds(tab.layout)) {
    const session = byId.get(id);
    if (session?.cwd && session.cwd !== "~") return session.cwd;
  }

  const file = focusedFileTab(tab);
  const cwd = file?.projectCwd ?? file?.cwd;
  if (cwd && cwd !== "~") return cwd;

  return null;
}

/** Working copy a tab runs in: its first session's worktree, else the folder
 * its focused file was opened from. Null when the tab has neither. */
export function workspaceTabWorktree(
  tab: WorkspaceTab,
  sessions: readonly Pick<Session, "id" | "cwd" | "worktreeCwd">[],
): string | null {
  const byId = sessionsById(sessions);
  for (const id of leafIds(tab.layout)) {
    const session = byId.get(id);
    if (session?.cwd && session.cwd !== "~") return sessionWorkCwd(session);
  }
  const cwd = focusedFileTab(tab)?.cwd;
  return cwd && cwd !== "~" ? cwd : null;
}

/** Tabs without a working copy show in every worktree. */
export function tabInWorktree(
  tab: WorkspaceTab,
  sessions: readonly Pick<Session, "id" | "cwd" | "worktreeCwd">[],
  worktree: string,
): boolean {
  const cwd = workspaceTabWorktree(tab, sessions);
  return !cwd || sameProjectPath(cwd, worktree);
}

export function focusedWorkspaceTabCwd(
  tab: WorkspaceTab,
  sessions: readonly Pick<Session, "id" | "cwd">[],
): string | null {
  const session = sessions.find((entry) => entry.id === tab.focusedId);
  const file = focusedFileTab(tab);
  return (
    session?.cwd ??
    file?.projectCwd ??
    file?.cwd ??
    workspaceTabCwd(tab, sessions)
  );
}

export function workspaceTabProject(
  tab: WorkspaceTab,
  sessions: Session[],
): string | null {
  const cwd = workspaceTabCwd(tab, sessions);
  if (!cwd) return null;
  const name = projectName(cwd);
  return name === "~" ? null : name;
}

export function findTabForProject(
  tabs: WorkspaceTab[],
  sessions: Session[],
  path: string,
): WorkspaceTab | undefined {
  return tabs.find((tab) => {
    const cwd = workspaceTabCwd(tab, sessions);
    return cwd ? sameProjectPath(cwd, path) : false;
  });
}

/** A tab is only openable as a chat when its session object is also mounted. */
export function findOpenSessionTab(
  tabs: readonly WorkspaceTab[],
  sessions: readonly Pick<Session, "id">[],
  sessionId: string,
): WorkspaceTab | undefined {
  if (!sessions.some((session) => session.id === sessionId)) return undefined;
  return tabs.find((tab) => leafIds(tab.layout).includes(sessionId));
}

export function filterTabsForProject(
  tabs: WorkspaceTab[],
  sessions: Session[],
  path: string,
): WorkspaceTab[] {
  return tabs.filter((tab) => {
    const cwd = workspaceTabCwd(tab, sessions);
    return cwd ? sameProjectPath(cwd, path) : false;
  });
}
