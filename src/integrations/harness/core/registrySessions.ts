import type {
  Block,
  HarnessId,
} from "../../../features/sessions/model/session";
import { getHarness } from "./harnessAdapter";
import { cancelIdlePark } from "./idlePark";

export async function stopHarnessSession(
  harness: HarnessId,
  sessionId: string,
): Promise<void> {
  cancelIdlePark(sessionId);
  const adapter = getHarness(harness);
  if (!adapter?.live) return;
  await adapter.stopSession(sessionId);
}

export async function forgetHarnessSession(
  harness: HarnessId,
  sessionId: string,
): Promise<void> {
  cancelIdlePark(sessionId);
  const adapter = getHarness(harness);
  if (!adapter) return;
  await adapter.forgetSession(sessionId);
}

/** Remove a provider session the app created only to discard it. */
export async function discardHarnessSession(
  harness: HarnessId,
  sessionId: string,
): Promise<void> {
  cancelIdlePark(sessionId);
  const adapter = getHarness(harness);
  await adapter?.discardSession?.(sessionId);
}

/**
 * Whether this harness can delete a session on the provider. The confirmation
 * dialog must not promise a provider delete the adapter cannot perform.
 */
export function canDeleteHarnessProviderSession(harness: HarnessId): boolean {
  return typeof getHarness(harness)?.deleteProviderSession === "function";
}

/**
 * Delete the thread's session on the provider. Resolves false for a harness or
 * session with nothing on the provider side to delete.
 */
export async function deleteHarnessProviderSession(
  harness: HarnessId,
  input: { sessionId: string; providerSessionId: string; cwd: string },
): Promise<boolean> {
  const adapter = getHarness(harness);
  if (!adapter?.deleteProviderSession) return false;
  return adapter.deleteProviderSession(input);
}

/**
 * Rename the thread's session on the provider. Resolves false for a harness
 * that cannot rename provider sessions.
 */
export async function renameHarnessProviderSession(
  harness: HarnessId,
  input: {
    sessionId: string;
    providerSessionId: string;
    cwd: string;
    title: string;
  },
): Promise<boolean> {
  const adapter = getHarness(harness);
  if (!adapter?.renameProviderSession) return false;
  return adapter.renameProviderSession(input);
}

/**
 * Archive the session on the provider, so the archived state round-trips with
 * the other clients of the same service.
 */
export async function archiveHarnessProviderSession(
  harness: HarnessId,
  input: {
    sessionId: string;
    providerSessionId: string;
    cwd: string;
    archived: boolean;
  },
): Promise<boolean> {
  const adapter = getHarness(harness);
  if (!adapter?.archiveProviderSession) return false;
  return adapter.archiveProviderSession(input);
}

export function bindHarnessSession(
  harness: HarnessId,
  threadId: string,
  providerSessionId: string,
  cwd: string,
  providerAccountId?: string,
  /** Restored transcript, so the adapter can reseed its task state. */
  blocks?: Block[],
): void {
  const adapter = getHarness(harness);
  adapter?.bindSession(threadId, providerSessionId, cwd, providerAccountId);
  if (!blocks || !adapter?.restoreTaskLists) return;
  const lists = blocks.flatMap((block) =>
    block.role === "tasks" && block.taskList ? [block.taskList] : [],
  );
  if (lists.length > 0) adapter.restoreTaskLists(threadId, lists);
}
