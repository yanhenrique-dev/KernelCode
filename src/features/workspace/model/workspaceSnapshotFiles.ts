import {
  parseRemotePath,
  remotePath,
} from "../../connections/model/remoteProjects";
import type { ReleaseNotesTabSource } from "./releaseNotes";
import type {
  CommitTabSource,
  FilePaneTab,
  PlanTabSource,
  SessionChangesSource,
} from "./layout";

export function sanitizeFile(raw: unknown): FilePaneTab | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  if (typeof value.id !== "string" || !value.id) return null;
  if (typeof value.path !== "string" || !value.path) return null;
  if (typeof value.cwd !== "string" || !value.cwd) return null;
  const plan = sanitizePlan(value.plan);
  const hasReleaseNotes = "releaseNotes" in value;
  const releaseNotes = sanitizeReleaseNotes(value.releaseNotes);
  const hasCommit = "commit" in value;
  const commit = sanitizeCommit(value.commit);
  const hasSessionChanges = "sessionChanges" in value;
  const sessionChanges = sanitizeSessionChanges(value.sessionChanges);
  const hasRemoteFile = "remoteFile" in value;
  const remoteFile = sanitizeRemoteFile(value.remoteFile);
  if (hasReleaseNotes && !releaseNotes) return null;
  if (hasCommit && !commit) return null;
  if (hasSessionChanges && !sessionChanges) return null;
  if (hasRemoteFile && !remoteFile) return null;
  const remoteOwner =
    remoteFile && typeof value.projectCwd === "string"
      ? parseRemotePath(value.projectCwd)
      : undefined;
  if (remoteFile && !remoteOwner) return null;
  if (
    remoteFile &&
    (value.plan != null ||
      releaseNotes ||
      commit ||
      sessionChanges ||
      value.terminal === true)
  )
    return null;
  if (
    sessionChanges &&
    (value.plan != null ||
      releaseNotes != null ||
      commit != null ||
      value.changes === true ||
      value.terminal === true)
  ) {
    return null;
  }
  if (
    releaseNotes &&
    (value.plan != null ||
      value.review === true ||
      value.changes === true ||
      sessionChanges != null ||
      value.terminal === true ||
      commit != null)
  ) {
    return null;
  }
  if (
    commit &&
    (value.plan != null ||
      value.review === true ||
      value.changes === true ||
      sessionChanges != null ||
      value.terminal === true)
  ) {
    return null;
  }
  return {
    id: value.id,
    path: remoteOwner ? remotePath(remoteOwner.environmentId, value.path) : value.path,
    cwd: remoteOwner ? remotePath(remoteOwner.environmentId, value.cwd) : value.cwd,
    ...(typeof value.projectCwd === "string" && value.projectCwd
      ? { projectCwd: value.projectCwd }
      : {}),
    ...(plan ? { plan } : {}),
    ...(releaseNotes ? { releaseNotes } : {}),
    ...(commit ? { commit } : {}),
    ...(sessionChanges ? { sessionChanges, review: true } : {}),
    ...(value.review === true ? { review: true } : {}),
    ...(value.changes === true ? { changes: true, review: true } : {}),
    ...(value.changeKind === "staged" || value.changeKind === "unstaged"
      ? { changeKind: value.changeKind }
      : {}),
    ...(value.terminal === true ? { terminal: true } : {}),
    ...(value.preview === true ? { preview: true } : {}),
  };
}

function sanitizeRemoteFile(raw: unknown): { machineId: string; projectId: string; relativePath: string } | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  if (
    typeof value.machineId !== "string" ||
    !value.machineId ||
    typeof value.projectId !== "string" ||
    !value.projectId ||
    typeof value.relativePath !== "string" ||
    !value.relativePath
  )
    return null;
  return {
    machineId: value.machineId,
    projectId: value.projectId,
    relativePath: value.relativePath,
  };
}

function sanitizeSessionChanges(
  raw: unknown,
): SessionChangesSource | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const sessionId = (raw as Record<string, unknown>).sessionId;
  return typeof sessionId === "string" && sessionId.trim()
    ? { sessionId: sessionId.trim() }
    : undefined;
}

function sanitizeCommit(raw: unknown): CommitTabSource | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const value = raw as Record<string, unknown>;
  if (typeof value.sha !== "string" || !value.sha.trim()) return undefined;
  if (typeof value.shortSha !== "string" || !value.shortSha.trim()) {
    return undefined;
  }
  if (typeof value.subject !== "string") return undefined;
  return {
    sha: value.sha.trim(),
    shortSha: value.shortSha.trim(),
    subject: value.subject,
  };
}

function sanitizeReleaseNotes(raw: unknown): ReleaseNotesTabSource | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const version = (raw as Record<string, unknown>).version;
  if (typeof version !== "string" || !version.trim()) return undefined;
  return { version: version.trim() };
}

function sanitizePlan(raw: unknown): PlanTabSource | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const value = raw as Record<string, unknown>;
  if (typeof value.sessionId !== "string" || !value.sessionId) return undefined;
  if (typeof value.blockId !== "string" || !value.blockId) return undefined;
  if (typeof value.title !== "string") return undefined;
  return {
    sessionId: value.sessionId,
    blockId: value.blockId,
    title: value.title,
  };
}
