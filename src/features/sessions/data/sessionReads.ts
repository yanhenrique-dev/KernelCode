import { invoke } from "../../../platform/tauri/invoke";
import { isMonoSession } from "../../monos/model/mono";
import { normalizeProjectPath } from "../../projects/model/recents";
import type { Block, Session } from "../model/session";

import { sanitizeBlock } from "./sessionBlockSanitize";
import { monoSavedBlocks, savedUpdatedAt } from "./sessionPersistence";
import {
  normalizeSummary,
  recordToSession,
  type MonoTranscriptPage,
  type SessionRecord,
  type SessionSearchResult,
  type SessionSummary,
} from "./sessionRecord";

export async function listSessionsByProject(
  cwd: string,
): Promise<SessionSummary[]> {
  if (!cwd || cwd === "~") return [];
  const rows = await invoke<SessionSummary[]>("session_list_by_project", {
    cwd: normalizeProjectPath(cwd),
  });
  // Sessions written by the removed DeepSeek Harness runtime stay on disk for
  // recovery, but must not surface as OpenCode threads with a foreign model.
  return rows
    .filter((row) => (row.harness as string) !== "dsh")
    .map(normalizeSummary);
}

export function rebaseProjectSessions(
  fromCwd: string,
  toCwd: string,
): Promise<void> {
  return invoke<void>("session_rebase_project", {
    fromCwd: normalizeProjectPath(fromCwd),
    toCwd: normalizeProjectPath(toCwd),
  });
}

export async function listLinkedSessions(): Promise<SessionSummary[]> {
  const rows = await invoke<SessionSummary[]>("session_list_linked");
  return rows.map(normalizeSummary);
}

export async function searchSessions(options: {
  query: string;
  searchOwner: string;
  cwd?: string;
  includeArchived?: boolean;
}): Promise<SessionSearchResult> {
  const query = options.query.trim();
  if (!query) return { hits: [], truncated: false };
  const result = await invoke<SessionSearchResult>("session_search", {
    options: {
      query,
      searchOwner: options.searchOwner,
      ...(options.cwd && options.cwd !== "~"
        ? { cwd: normalizeProjectPath(options.cwd) }
        : {}),
      ...(options.includeArchived ? { includeArchived: true } : {}),
    },
  });
  return {
    hits: Array.isArray(result?.hits) ? result.hits : [],
    truncated: !!result?.truncated,
  };
}

export function cancelSessionSearch(searchOwner: string): Promise<void> {
  return invoke<void>("cancel_session_search", { searchOwner });
}

export const MONO_PAGE_TURNS = 10;

export async function getMonoTranscriptPage(
  sessionId: string,
  options: {
    before?: number;
    beforeBlockId?: string;
    aroundBlockId?: string;
  } = {},
): Promise<MonoTranscriptPage> {
  const page = await invoke<MonoTranscriptPage>("mono_session_page", {
    sessionId,
    before: options.before ?? null,
    beforeBlockId: options.beforeBlockId ?? null,
    aroundBlockId: options.aroundBlockId ?? null,
  });
  return {
    ...page,
    blocks: page.blocks
      .map((block) => sanitizeBlock(block, { hydrate: true }))
      .filter((block): block is Block => !!block),
  };
}

export function findMonoTranscript(
  sessionId: string,
  query: string,
): Promise<string[]> {
  return invoke("mono_session_find", { sessionId, query });
}

export async function getSession(sessionId: string): Promise<Session | null> {
  return readSession(sessionId);
}

/** Read the saved conversation without waiting for optional provider-log repairs. */
export async function readSession(sessionId: string): Promise<Session | null> {
  const record = await invoke<SessionRecord | null>(
    isMonoSession(sessionId) ? "mono_session_get" : "session_get",
    {
      sessionId,
    },
  );
  if (!record || record.harness === "dsh") return null;
  // Seed the optimistic token from the revision this window actually read.
  // Without this the first save of every loaded session had no expected
  // value and could overwrite a transcript another window had already moved
  // ahead of it.
  savedUpdatedAt.set(sessionId, record.updatedAt);
  const session = recordToSession(record);
  if (session.monoTranscript) monoSavedBlocks.set(sessionId, session.blocks);
  return session;
}

/** Fetched output stays off its block, so saves never ship it back. */
const TOOL_DETAIL_CACHE_CHARS = 2_000_000;
const toolDetailCache = new Map<string, string | null>();
let toolDetailCacheChars = 0;

/**
 * Output a loaded transcript omitted (`detailOmitted`), read when its row is
 * expanded. `stepId` names a step inside the block's subagent run.
 */
export async function loadToolDetail(
  sessionId: string,
  blockId: string,
  stepId?: string,
): Promise<string | null> {
  const key = `${sessionId}\0${blockId}\0${stepId ?? ""}`;
  const cached = toolDetailCache.get(key);
  if (cached !== undefined) {
    toolDetailCache.delete(key);
    toolDetailCache.set(key, cached);
    return cached;
  }
  const detail = await invoke<string | null>("session_tool_detail", {
    sessionId,
    blockId,
    stepId: stepId ?? null,
  });
  toolDetailCache.set(key, detail);
  toolDetailCacheChars += detail?.length ?? 0;
  for (const [oldest, value] of toolDetailCache) {
    if (toolDetailCacheChars <= TOOL_DETAIL_CACHE_CHARS) break;
    if (oldest === key) break;
    toolDetailCache.delete(oldest);
    toolDetailCacheChars -= value?.length ?? 0;
  }
  return detail;
}
