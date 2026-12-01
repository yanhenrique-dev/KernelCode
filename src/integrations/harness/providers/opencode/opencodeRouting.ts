import {
  asRecord,
  openCodeSelectionConfig,
  rememberBounded,
  sameDirectory,
  stringField,
} from "./opencodeProtocol";
import {
  finishActiveTurn,
  MAX_TRACKED_PARENTS,
  liveByThread,
  resumeByThread,
  stopTurnWatchdog,
  type Live,
} from "./opencodeLive";
import { stopOpenCodeSession } from "./opencodeLifecycle";
import { TEXT_EVENT_TYPES, TOOL_EVENT_TYPES } from "./opencodeV2Events";

export function isNativePartEvent(type: string): boolean {
  return (
    TEXT_EVENT_TYPES.has(type) ||
    TOOL_EVENT_TYPES.has(type) ||
    type === "session.step.started" ||
    type === "session.step.ended" ||
    type === "session.step.failed" ||
    type === "session.snapshot"
  );
}

/**
 * Background commands are project-scoped on the server, so every live in
 * the same directory records them. While one runs, the app keeps the stream
 * open instead of parking the session (see hasOpenCodeBackgroundWork).
 */
export function applyShellEvent(
  type: string,
  properties: Record<string, unknown>,
  event: Record<string, unknown>,
): boolean {
  if (type !== "shell.created" && type !== "shell.exited") return false;
  const info = asRecord(properties.info);
  const id =
    type === "shell.created"
      ? stringField(info, "id")
      : (stringField(properties, "id") ?? stringField(info, "id"));
  if (!id) return true;
  const command = stringField(info, "command");
  const directory =
    stringField(asRecord(event.location), "directory") ??
    stringField(info, "cwd");
  for (const candidate of liveByThread.values()) {
    if (type === "shell.created") {
      if (!directory || !sameDirectory(directory, candidate.cwd)) continue;
      if (command) candidate.runningShells.set(id, command);
    } else if (!candidate.runningShells.has(id)) {
      continue;
    }
    if (type === "shell.exited") candidate.runningShells.delete(id);
    candidate.onEvent({
      type: "background.updated",
      tasks: [...candidate.runningShells.values()],
    });
  }
  return true;
}

/**
 * Session lifecycle events establish ancestry, including nested subagents.
 * Record them before applying the parent transcript's session filter.
 */
export function applySessionLifecycle(
  live: Live,
  type: string,
  properties: Record<string, unknown>,
): boolean {
  if (type !== "session.created" && type !== "session.updated") return false;
  const id =
    stringField(properties, "sessionID") ??
    stringField(asRecord(properties.info), "id");
  const parentId =
    stringField(properties, "parentID") ??
    stringField(asRecord(properties.info), "parentID");
  if (id) {
    // A later `session.updated` may omit parentID; erasing a known parent
    // would make a child look foreign and drop its events. Keep the first
    // definitive value (including the undefined root marker).
    if (parentId !== undefined) {
      rememberBounded(
        live.sessionParentById,
        id,
        parentId,
        MAX_TRACKED_PARENTS,
      );
    } else if (!live.sessionParentById.has(id)) {
      rememberBounded(
        live.sessionParentById,
        id,
        undefined,
        MAX_TRACKED_PARENTS,
      );
    }
  }
  return true;
}

export type ChildCompletionStatus = "error" | "ok";

export function childCompletionStatus(
  type: string,
  properties: Record<string, unknown>,
): ChildCompletionStatus | undefined {
  return type === "session.error"
    ? "error"
    : type === "session.idle" ||
        (type === "session.status" &&
          stringField(asRecord(properties.status), "type") === "idle")
      ? "ok"
      : undefined;
}

/**
 * Reflect server-side session changes KernelCode did not author. A rename
 * forwards the new title, a move follows the session into its new directory,
 * and a deletion severs the visible binding so the next send starts a fresh
 * provider session instead of failing on a stale id.
 */
export function applyExternalSessionChange(
  live: Live,
  type: string,
  properties: Record<string, unknown>,
): void {
  if (type === "session.model.selected" || type === "session.agent.selected") {
    const selection = openCodeSelectionConfig(type, properties);
    if (selection) live.onEvent({ type: "session.configChanged", ...selection });
    return;
  }
  if (type === "session.renamed") {
    const title = stringField(properties, "title");
    if (title) live.onEvent({ type: "session.infoChanged", title });
    return;
  }
  if (type === "session.moved") {
    const directory = stringField(asRecord(properties.location), "directory");
    if (!directory || sameDirectory(directory, live.cwd)) return;
    // Follow the move so the next turn resumes the same provider session in
    // its new directory instead of forking it back into the old folder.
    resumeByThread.set(live.threadId, {
      sessionId: live.openCodeSessionId,
      cwd: directory,
    });
    // The client scopes every route by directory. Update it in place: a new
    // client would lose the live SSE subscription and every pending
    // permission/form already routed through the old one.
    live.client.setDirectory(directory);
    live.cwd = directory;
    live.onEvent({ type: "session.infoChanged", directory });
    return;
  }
  if (type === "session.archived" || type === "session.unarchived") {
    // The archive state belongs to the server; another client changed it.
    live.onEvent({
      type: "session.infoChanged",
      archived: type === "session.archived",
    });
    return;
  }
  // session.deleted: the binding is severed on the server. Drop the cached
  // live so the next send starts a fresh provider session instead of 404ing
  // on a stale id. Teardown below can no longer find the detached live, so
  // release its timers and waiters here instead of leaking them.
  stopTurnWatchdog(live);
  if (live.inboxGraceTimer !== undefined) {
    clearTimeout(live.inboxGraceTimer);
    live.inboxGraceTimer = undefined;
  }
  // "settled" closes the local prompt without replying to a deleted session.
  for (const pending of live.approvals.values()) pending.resolve("settled");
  live.approvals.clear();
  for (const pending of live.questions.values())
    pending.resolve({ kind: "settled" });
  live.questions.clear();
  finishActiveTurn(live);
  liveByThread.delete(live.threadId);
  resumeByThread.delete(live.threadId);
  // Closing the stream must not double-report through the end-of-stream path.
  live.muteUpdates = true;
  live.onEvent({
    type: "session.providerLost",
    message: "The OpenCode session was deleted in another client.",
  });
  void stopOpenCodeSession(live.threadId).catch(() => undefined);
}

export async function isDescendantSession(
  live: Live,
  sessionId: string,
): Promise<boolean> {
  const visited = new Set<string>();
  let current: string | undefined = sessionId;
  while (current && !visited.has(current)) {
    if (current === live.openCodeSessionId) return true;
    visited.add(current);
    if (!live.sessionParentById.has(current)) {
      // Resumed children may predate the SSE subscription. Resolve their
      // ancestry from the server instead of relying on session.created alone.
      const session = await live.client.getSession(current);
      rememberBounded(
        live.sessionParentById,
        current,
        session.parentID,
        MAX_TRACKED_PARENTS,
      );
    }
    current = live.sessionParentById.get(current);
  }
  return false;
}
