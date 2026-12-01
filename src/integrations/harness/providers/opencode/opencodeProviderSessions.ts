import { ProviderDeleteUnavailableError } from "../../core/providerDelete";
import { resolveOpenCodeBinary } from "../../core/child";
import { OpenCodeClient } from "./opencodeClient";
import { liveByThread, resumeByThread } from "./opencodeLive";
import { isOpenCodeNotFound } from "./opencodeProtocol";
import {
  existingOpenCodeService,
  resolveOpenCodeV2Service,
} from "./opencodeService";
import { isHttpNotFound } from "./opencodeErrors";

/**
 * Delete a thread's session on the OpenCode server itself. A live thread reuses
 * its client; anything else resolves the service again from the session's cwd,
 * which is also why a disconnected session fails with a reconnect hint.
 */
export async function deleteOpenCodeProviderSession(input: {
  sessionId: string;
  providerSessionId: string;
  cwd: string;
}): Promise<boolean> {
  const live = liveByThread.get(input.sessionId);
  const providerSessionId = (
    live?.openCodeSessionId ?? input.providerSessionId
  ).trim();
  if (!providerSessionId) return false;
  if (live) {
    await live.client.purgeSession(providerSessionId);
    return true;
  }
  const cwd = resumeByThread.get(input.sessionId)?.cwd ?? input.cwd;
  let client: OpenCodeClient;
  try {
    const { path } = await resolveOpenCodeBinary();
    const service = await resolveOpenCodeV2Service(path, cwd);
    client = new OpenCodeClient(service.url, cwd);
  } catch (error) {
    throw new ProviderDeleteUnavailableError(
      error instanceof Error ? error.message : String(error),
    );
  }
  await client.purgeSession(providerSessionId);
  return true;
}

/**
 * Rename a thread's session on the OpenCode server itself. A live thread reuses
 * its client; anything else resolves the service again from the session's cwd.
 * Resolves false when the thread never reached a provider.
 */
export async function renameOpenCodeProviderSession(input: {
  sessionId: string;
  providerSessionId: string;
  cwd: string;
  title: string;
}): Promise<boolean> {
  const live = liveByThread.get(input.sessionId);
  const providerSessionId = (
    live?.openCodeSessionId ?? input.providerSessionId
  ).trim();
  const title = input.title.trim();
  if (!providerSessionId || !title) return false;
  if (live) {
    await live.client.updateSession(providerSessionId, { title });
    return true;
  }
  const cwd = resumeByThread.get(input.sessionId)?.cwd ?? input.cwd;
  const { path } = await resolveOpenCodeBinary();
  const service = await resolveOpenCodeV2Service(path, cwd);
  const client = new OpenCodeClient(service.url, cwd);
  await client.updateSession(providerSessionId, { title });
  return true;
}

/**
 * Archive the session on the server, so the archived state round-trips with
 * the other clients of the same OpenCode service.
 */
export async function archiveOpenCodeProviderSession(input: {
  sessionId: string;
  providerSessionId: string;
  cwd: string;
  archived: boolean;
}): Promise<boolean> {
  const live = liveByThread.get(input.sessionId);
  const providerSessionId = (
    live?.openCodeSessionId ?? input.providerSessionId
  ).trim();
  if (!providerSessionId) return false;
  if (live) {
    await live.client.updateSession(providerSessionId, {
      archived: input.archived,
    });
    return true;
  }
  const cwd = resumeByThread.get(input.sessionId)?.cwd ?? input.cwd;
  const { path } = await resolveOpenCodeBinary();
  const service = await resolveOpenCodeV2Service(path, cwd);
  const client = new OpenCodeClient(service.url, cwd);
  await client.updateSession(providerSessionId, { archived: input.archived });
  return true;
}

export function bindOpenCodeSession(
  threadId: string,
  providerSessionId: string,
  cwd: string,
): void {
  const sessionId = providerSessionId.trim();
  if (!threadId || !sessionId || !cwd.trim()) return;
  resumeByThread.set(threadId, { sessionId, cwd });
}

export type OpenCodeReconcileResult = {
  /**
   * `alive` keeps the restored binding, `missing` proves the server no longer
   * knows the session and the caller may clear it, `offline` means no check
   * was possible, so nothing changed.
   */
  state: "alive" | "missing" | "offline";
  /** The server still executes a turn for this session. */
  active: boolean;
};

/**
 * Validate one restored binding against the service that is already running,
 * without starting one. `GET /api/session/{id}` proves the session exists;
 * `GET /api/session/active` reports whether its turn survived the restart.
 * Unknown failures report `offline` so a flaky network never strips a valid
 * binding — only a decisive 404 may clear one.
 */
export async function reconcileOpenCodeSession(input: {
  sessionId: string;
  providerSessionId: string;
  cwd: string;
}): Promise<OpenCodeReconcileResult> {
  const providerSessionId = input.providerSessionId.trim();
  if (!providerSessionId) return { state: "missing", active: false };
  try {
    const { path } = await resolveOpenCodeBinary();
    const service = await existingOpenCodeService(path, input.cwd);
    if (!service) return { state: "offline", active: false };
    const client = new OpenCodeClient(service.url, input.cwd);
    await client.getSession(providerSessionId);
    const activeIds = await client
      .listActiveSessions()
      .catch(() => [] as string[]);
    return { state: "alive", active: activeIds.includes(providerSessionId) };
  } catch (error) {
    if (isOpenCodeNotFound(error) || isHttpNotFound(error)) {
      return { state: "missing", active: false };
    }
    return { state: "offline", active: false };
  }
}
