import { looksLikeProject } from "../../projects/model/recents";
import { pathKey, projectName } from "../../../shared/lib/paths";
import {
  addSessionToFolder,
  createFolderWithSessions,
  loadSessionFolders,
  placeSessionInFolder,
  saveSessionFolders,
  setFolderCustomColor,
} from "../../sessions/model/sessionFolders";
import type { Session } from "../../sessions/model/session";
import type { AgentAppHost } from "./agentAppTypes";
import { optionalString, requiredString } from "./agentAppFields";

/**
 * The project an action works in. A session works in its own; a Mono works on
 * several, so it names one with "project" (its path or name), and may leave it
 * out when it has one project or is in one of its own.
 */
export function requireProject(
  source: Session,
  input: Record<string, unknown>,
  host: AgentAppHost,
): string {
  const mono = host.monoOf?.(source.id);
  const named = optionalString(input.project, "project", 4096);
  if (!mono) {
    if (named) throw new Error("project is only for a Mono");
    if (!looksLikeProject(source.cwd))
      throw new Error("Choose a project folder in this session first");
    return source.cwd;
  }
  const choices = () =>
    mono.projects.length
      ? mono.projects.map((path) => `${projectName(path)} (${path})`).join(", ")
      : "none yet; the user adds them from your details panel";
  if (named) {
    const byPath = mono.projects.find(
      (path) => pathKey(path) === pathKey(named),
    );
    const byName = mono.projects.filter(
      (path) => projectName(path) === named,
    );
    const match = byPath ?? (byName.length === 1 ? byName[0] : undefined);
    if (!match) throw new Error(`Not one of your projects. Yours: ${choices()}`);
    return match;
  }
  const own = mono.projects.find(
    (path) => pathKey(path) === pathKey(source.cwd),
  );
  if (own) return own;
  if (mono.projects.length === 1) return mono.projects[0];
  throw new Error(`Pass "project" to choose one. Yours: ${choices()}`);
}

/** A Mono's chat lives outside its projects; project access follows its roster. */
export function canAccessAgentAppProject(
  source: Session,
  cwd: string,
  monoProjects?: readonly string[],
): boolean {
  return (monoProjects ?? [source.cwd]).some(
    (project) => pathKey(project) === pathKey(cwd),
  );
}

export async function projectSession(
  source: Session,
  id: string,
  input: Record<string, unknown>,
  host: AgentAppHost,
): Promise<Session> {
  const cwd = requireProject(source, input, host);
  if (!(await host.sessions(cwd)).some((session) => session.id === id))
    throw new Error("Session was not found in this project");
  const target = await host.session(id);
  if (!target || pathKey(target.cwd) !== pathKey(cwd))
    throw new Error("Session was not found in this project");
  return target;
}

/**
 * Puts a session a Mono started into the sidebar folder named after it,
 * making that folder in its color the first time.
 */
export function fileInMonoFolder(
  cwd: string,
  sessionId: string,
  folder: { name: string; color: string },
): void {
  const folders = loadSessionFolders(cwd);
  const own = folders.find((entry) => entry.name === folder.name);
  if (own) {
    saveSessionFolders(cwd, addSessionToFolder(folders, own.id, sessionId));
    return;
  }
  const created = createFolderWithSessions(folders, [sessionId], folder.name);
  saveSessionFolders(
    cwd,
    setFolderCustomColor(created.folders, created.id, folder.color),
  );
}

export async function handleWorktrees(
  source: Session,
  action: string,
  input: Record<string, unknown>,
  host: AgentAppHost,
): Promise<unknown> {
  if (action === "worktrees.list")
    return host.worktrees(requireProject(source, input, host));
  const cwd = requireProject(source, input, host);
  const branch = requiredString(input.branch, "branch", 400);
  const existing = input.existing ?? false;
  if (typeof existing !== "boolean")
    throw new Error("existing must be a boolean");
  const base = optionalString(input.base, "base", 400);
  if (existing && base)
    throw new Error("base cannot be set for an existing branch");
  return host.createWorktree(cwd, branch, base ?? "HEAD", existing);
}

export async function handleFolders(
  source: Session,
  action: string,
  input: Record<string, unknown>,
  host: AgentAppHost,
): Promise<unknown> {
  const cwd = requireProject(source, input, host);
  if (action === "folders.list") {
    return {
      cwd,
      folders: loadSessionFolders(cwd).map(({ id, name, sessionIds }) => ({
        id,
        name,
        sessionIds,
      })),
    };
  }
  const sessionId = requiredString(input.sessionId, "sessionId", 256);
  const folderId = optionalString(input.folderId, "folderId", 256);
  const newFolderName = optionalString(
    input.newFolderName,
    "newFolderName",
    100,
  );
  if (!!folderId === !!newFolderName)
    throw new Error("Supply exactly one of folderId or newFolderName");
  if (!(await host.sessions(cwd)).some((session) => session.id === sessionId))
    throw new Error("Session was not found in this project");
  const folders = loadSessionFolders(cwd);
  if (folderId && !folders.some((folder) => folder.id === folderId))
    throw new Error("Folder was not found in this project");
  const next = placeSessionInFolder(
    folders,
    sessionId,
    folderId
      ? { kind: "existing", folderId }
      : { kind: "new", name: newFolderName! },
  );
  saveSessionFolders(cwd, next);
  const folder = next.find((entry) => entry.sessionIds.includes(sessionId));
  return { sessionId, folderId: folder?.id, folderName: folder?.name };
}
