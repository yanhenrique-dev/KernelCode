import { invoke } from "../../../platform/tauri/invoke";
import { isMonoSession } from "../../monos/model/mono";
import { normalizeProjectPath } from "../../projects/model/recents";
import type { Block, LinkedWorkItem, Session } from "../model/session";

import { sanitizeBlock } from "./sessionBlockSanitize";
import {
  monoSavedBlocks,
  persistableMeta,
  sanitizeLinkedWorkItem,
  sanitizeSessionForPersist,
  savedUpdatedAt,
  shouldPersistSession,
} from "./sessionPersistence";
import {
  normalizeSummary,
  type SessionSummary,
  type SessionUpsertPayload,
} from "./sessionRecord";

/**
 * `session_upsert` runs off the main thread, so two writes for the same
 * session could otherwise land in either order and let an older transcript
 * overwrite a newer one. Chain them per session; different sessions still
 * write concurrently.
 */
const sessionWriteQueues = new Map<string, Promise<unknown>>();
const sessionWriteLeadById = new Map<string, string>();
const deletedSessionIds = new Set<string>();

function enqueueSessionWrite<T>(
  sessionId: string,
  operation: () => Promise<T>,
): Promise<T> {
  const previous = sessionWriteQueues.get(sessionId) ?? Promise.resolve();
  const run = previous.catch(() => undefined).then(operation);
  const tail = run.then(
    () => undefined,
    () => undefined,
  );
  sessionWriteQueues.set(sessionId, tail);
  void tail.then(() => {
    if (sessionWriteQueues.get(sessionId) === tail) {
      sessionWriteQueues.delete(sessionId);
      sessionWriteLeadById.delete(sessionId);
    }
  });
  return run;
}

const monoBlockPayloads = new WeakMap<Block, Block | null>();
function monoPersistedBlock(block: Block): Block | null {
  if (monoBlockPayloads.has(block)) return monoBlockPayloads.get(block)!;
  const payload = sanitizeBlock(block);
  monoBlockPayloads.set(block, payload);
  return payload;
}

export async function upsertSession(
  session: Session,
): Promise<SessionSummary | null> {
  if (!shouldPersistSession(session) || deletedSessionIds.has(session.id)) {
    return null;
  }
  const mono = !!session.monoTranscript || isMonoSession(session.id);
  const snapshot = mono
    ? session.blocks.filter((block) => monoPersistedBlock(block) !== null)
    : session.blocks;
  if (session.orchestrationLeadId) {
    sessionWriteLeadById.set(session.id, session.orchestrationLeadId);
  } else {
    sessionWriteLeadById.delete(session.id);
  }
  const summary = await enqueueSessionWrite(session.id, async () => {
    if (deletedSessionIds.has(session.id)) return null;
    // Build the payload inside the queue: `persistableMeta` reads the version
    // this write expects to replace, and two saves queued in the same tick
    // would otherwise both expect the version before the first one.
    const payload = mono
      ? persistableMeta(session)
      : sanitizeSessionForPersist(session);
    if (mono) {
      const previous = monoSavedBlocks.get(session.id);
      let same = 0;
      if (previous) {
        while (
          same < previous.length &&
          same < snapshot.length &&
          previous[same] === snapshot[same]
        )
          same++;
      }
      const changed =
        !previous || same !== previous.length || same !== snapshot.length;
      const summary = await invoke<SessionSummary>("mono_session_upsert", {
        session: {
          ...payload,
          blocks: changed
            ? snapshot.slice(same).map((block) => monoPersistedBlock(block)!)
            : [],
        },
        afterBlockId: same > 0 ? snapshot[same - 1].id : null,
        fromBlockId:
          same === 0
            ? previous !== undefined
              ? (previous[0]?.id ?? null)
              : (session.monoTranscript?.firstBlockId ?? null)
            : null,
        blocksChanged: changed,
        appendOnly: previous?.length === 0,
      });
      monoSavedBlocks.set(session.id, snapshot);
      if (summary) savedUpdatedAt.set(session.id, summary.updatedAt);
      return summary;
    }
    const written = await invoke<SessionSummary>("session_upsert", {
      session: {
        ...payload,
        blocks: (payload as SessionUpsertPayload).blocks.map((block) =>
          block.orchestrationLeadId &&
          deletedSessionIds.has(block.orchestrationLeadId)
            ? { ...block, orchestrationLeadId: undefined }
            : block,
        ),
      },
    });
    // Queued writes chain on this promise, so the stamp has to land before
    // the next operation starts — not after `enqueueSessionWrite` resolves.
    if (written) savedUpdatedAt.set(session.id, written.updatedAt);
    return written;
  });
  return summary ? normalizeSummary(summary) : null;
}

export async function deleteSession(
  sessionId: string,
  imagePaths: string[] = [],
): Promise<void> {
  deletedSessionIds.add(sessionId);
  savedUpdatedAt.delete(sessionId);
  try {
    // A lead with workers still has writes in flight. Finish those before
    // the deletion transaction strips their ownership metadata.
    const pendingWrites = [...sessionWriteQueues.entries()]
      .filter(
        ([queuedSessionId]) =>
          queuedSessionId === sessionId ||
          sessionWriteLeadById.get(queuedSessionId) === sessionId,
      )
      .map(([, pending]) => pending);
    if (pendingWrites.length > 0) await Promise.all(pendingWrites);
    await enqueueSessionWrite(sessionId, () =>
      invoke<void>("session_delete", { sessionId, imagePaths }),
    );
    monoSavedBlocks.delete(sessionId);
    // The webview's timer cannot keep a process alive; `unref` is a Node-only
    // API and the DOM overload types this handle as a number.
    setTimeout(() => deletedSessionIds.delete(sessionId), 60_000);
  } catch (error) {
    deletedSessionIds.delete(sessionId);
    throw error;
  }
}

/** Delete a draft-only record while allowing its still-open blank session id to be saved later. */
export async function discardDraftSessionRecord(
  sessionId: string,
): Promise<void> {
  await enqueueSessionWrite(sessionId, () =>
    invoke<void>("session_delete", { sessionId, imagePaths: [] }),
  );
  monoSavedBlocks.delete(sessionId);
}

export async function setSessionArchived(
  sessionId: string,
  archived: boolean,
): Promise<void> {
  await enqueueSessionWrite(sessionId, () =>
    invoke<void>("session_set_archived", { sessionId, archived }),
  );
}

export async function setSessionPinned(
  sessionId: string,
  pinned: boolean,
): Promise<void> {
  await invoke<void>("session_set_pinned", { sessionId, pinned });
}

export async function setSessionLinkedWorkItem(
  sessionId: string,
  value: LinkedWorkItem | undefined,
): Promise<void> {
  const linkedWorkItem = sanitizeLinkedWorkItem(value);
  await enqueueSessionWrite(sessionId, () =>
    invoke<void>("session_set_linked_work_item", {
      sessionId,
      linkedWorkItem: linkedWorkItem ?? null,
    }),
  );
}

/** Drain pending saves before a worktree removal changes stored session context. */
export async function flushSessionWrites(): Promise<void> {
  await Promise.all([...sessionWriteQueues.values()]);
}

/**
 * `session_set_in_flight` runs off the main thread, so two replaces could
 * otherwise land in either order and restore a stale busy snapshot.
 */
let inFlightWrite: Promise<unknown> = Promise.resolve();

export async function replaceInFlightSessions(
  refs: { sessionId: string; cwd: string }[],
): Promise<void> {
  const run = inFlightWrite
    .catch(() => undefined)
    .then(() =>
      invoke("session_set_in_flight", {
        sessions: refs.map((ref) => ({
          sessionId: ref.sessionId,
          cwd: normalizeProjectPath(ref.cwd),
        })),
      }),
    );
  inFlightWrite = run;
  await run;
}

/** Kept across Vite reloads; boot must not delete the only copy. */
export async function listInFlightSessions(): Promise<
  { sessionId: string; cwd: string }[]
> {
  const rows = await invoke<{ sessionId: string; cwd: string }[]>(
    "session_list_in_flight",
  );
  return Array.isArray(rows) ? rows : [];
}

/**
 * `workspace_set_snapshot` runs off the main thread, so two saves could
 * otherwise finish out of order and keep an older layout.
 */
let workspaceWrite: Promise<unknown> = Promise.resolve();

export async function saveWorkspaceSnapshot(snapshot: unknown): Promise<void> {
  const run = workspaceWrite
    .catch(() => undefined)
    .then(() => invoke("workspace_set_snapshot", { snapshot }));
  workspaceWrite = run;
  await run;
}

export async function loadWorkspaceSnapshot(): Promise<unknown | null> {
  const raw = await invoke<unknown | null>("workspace_get_snapshot");
  return raw ?? null;
}
