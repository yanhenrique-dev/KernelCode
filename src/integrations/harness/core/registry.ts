import type {
  Block,
  HarnessId,
  RuntimeMode,
} from "../../../features/sessions/model/session";
import { invokeCommand } from "../../../platform/tauri/commands";
import { invoke, isTauri } from "../../../platform/tauri/invoke";
import type { GeneratedSessionTitle } from "../../../features/sessions/model/sessionTitle";
import type { PrContent } from "../../../features/source-control/model/gitText";
import type { UserQuestionReply } from "../../../features/sessions/model/userQuestion";
import type {
  ApprovalDecision,
  CompactContextInput,
  QueueTurnInput,
  QueueTurnPreflight,
  RewindLastTurnInput,
  RewindLastTurnResult,
  SavedPermission,
  ProviderConfigEntry,
  ProviderPlugin,
  SendTurnInput,
  SteerTurnInput,
} from "./types";
import type { RunCommandInput, TitleInput } from "./harnessAdapter";
import { getHarness, requireHarness } from "./harnessAdapter";
import { cancelIdlePark, scheduleIdlePark } from "./idlePark";
import {
  activeTurnSessions,
  queueSessionOperation,
  queueSteerOperation,
} from "./sessionQueue";

// Public surface stays on this facade; each implementation lives in the
// focused module that owns its state. Re-exports keep every caller unchanged.
export {
  getHarness,
  isLiveHarness,
  listHarnesses,
  registerHarness,
  requireHarness,
  resetHarnessRegistryForTests,
} from "./harnessAdapter";
export type {
  HarnessAdapter,
  RunCommandInput,
  TextPromptInput,
  TitleInput,
} from "./harnessAdapter";
export {
  HARNESS_IDLE_PARK_MS,
  IDLE_PARK_RETRY_MS,
  configureHarnessIdlePark,
  enforceHarnessIdleLimit,
  resetHarnessIdlePark,
} from "./idlePark";
export type { HarnessIdleParkPolicy } from "./idlePark";
export { refreshHarnessCatalogs } from "./catalogProbe";
export {
  canRunHarnessTextPrompt,
  runHarnessTextPrompt,
  stopHarnessTextPrompts,
  warmupHarnessText,
} from "./textPrompt";

export function sendHarnessTurn(
  input: SendTurnInput & { harness: HarnessId },
): Promise<void> {
  return queueSessionOperation(input.sessionId, async () => {
    const adapter = requireHarness(input.harness);
    if (!adapter.live) {
      throw new Error(`${input.harness} is not connected yet`);
    }
    cancelIdlePark(input.sessionId);
    const controlled = typeof isTauri === "function" && isTauri();
    if (controlled)
      await invoke("control_authorize_turn", {
        sessionId: input.sessionId,
        cwd: input.cwd,
        appAccess: input.appAccess === true,
      });
    activeTurnSessions.add(input.sessionId);
    try {
      await adapter.sendTurn({
        ...input,
        onAccepted: () => {
          input.onEvent({ type: "turn.ready" });
          input.onAccepted?.();
        },
      });
    } finally {
      activeTurnSessions.delete(input.sessionId);
      if (controlled)
        await invokeCommand("control_turn_finished", {
          sessionId: input.sessionId,
        });
      scheduleIdlePark(input.harness, input.sessionId);
    }
  });
}

/**
 * Run a native command outside a user turn (goal pause/resume/clear). It does
 * not take the turn lane: state commands are admitted while the turn runs,
 * and waiting for `session/wait` would keep a goal clear stuck behind the very
 * goal it clears.
 */
export function runHarnessCommand(
  input: RunCommandInput & { harness: HarnessId },
): Promise<void> {
  const adapter = getHarness(input.harness);
  if (adapter?.runCommand == null) {
    return Promise.reject(
      new Error(`${input.harness} does not support native commands`),
    );
  }
  cancelIdlePark(input.sessionId);
  return adapter.runCommand(input).finally(() => {
    scheduleIdlePark(input.harness, input.sessionId);
  });
}

/**
 * Apply an access mode immediately on a live provider. It deliberately skips
 * the turn lane: permission is a state command, and a running turn must not
 * keep the user waiting for the new mode. Without a live process the next
 * turn carries the mode, so the caller treats false as "already handled".
 */
export function applyHarnessRuntimeMode(input: {
  harness: HarnessId;
  sessionId: string;
  runtimeMode: RuntimeMode;
}): Promise<boolean> {
  const adapter = getHarness(input.harness);
  if (!adapter?.applyRuntimeMode) return Promise.resolve(false);
  cancelIdlePark(input.sessionId);
  return adapter.applyRuntimeMode(input).then((applied) => {
    if (applied) scheduleIdlePark(input.harness, input.sessionId);
    return applied;
  });
}

export function canCompactHarnessContext(id: HarnessId): boolean {
  const adapter = getHarness(id);
  return adapter?.live === true && adapter.compactContext != null;
}

export function compactHarnessContext(
  input: CompactContextInput & { harness: HarnessId },
): Promise<void> {
  return queueSessionOperation(input.sessionId, async () => {
    const adapter = requireHarness(input.harness);
    if (!adapter.live) {
      throw new Error(`${input.harness} is not connected yet`);
    }
    if (!adapter.compactContext) {
      throw new Error(`${input.harness} does not support manual compaction`);
    }
    cancelIdlePark(input.sessionId);
    try {
      await adapter.compactContext(input);
    } finally {
      scheduleIdlePark(input.harness, input.sessionId);
    }
  });
}

export function canSteerHarness(id: HarnessId): boolean {
  const adapter = getHarness(id);
  if (!adapter?.live) return false;
  return adapter.canSteer !== false;
}

export function canRewindHarnessLastTurn(id: HarnessId): boolean {
  const adapter = getHarness(id);
  return adapter?.live === true && adapter.rewindLastTurn != null;
}

export function rewindHarnessLastTurn(
  input: RewindLastTurnInput & { harness: HarnessId },
): Promise<RewindLastTurnResult> {
  return queueSessionOperation(input.sessionId, async () => {
    const adapter = requireHarness(input.harness);
    if (!adapter.rewindLastTurn) {
      throw new Error(
        `${input.harness} does not support editing the last message`,
      );
    }
    cancelIdlePark(input.sessionId);
    try {
      return await adapter.rewindLastTurn(input);
    } finally {
      scheduleIdlePark(input.harness, input.sessionId);
    }
  });
}

export function steerHarnessTurn(
  input: SteerTurnInput & { harness: HarnessId },
): Promise<void> {
  return queueSteerOperation(input.sessionId, async () => {
    const adapter = requireHarness(input.harness);
    if (!adapter.live) {
      throw new Error(`${input.harness} is not connected yet`);
    }
    cancelIdlePark(input.sessionId);
    await adapter.steerTurn(input);
  });
}

/**
 * Whether a follow-up can enter the provider's own prompt queue right now.
 * The adapter checks the live process; this only gates on the capability.
 */
export function canQueueHarnessTurn(
  input: QueueTurnPreflight & { harness: HarnessId },
): boolean {
  const adapter = getHarness(input.harness);
  if (!adapter?.live || adapter.queueTurn == null) return false;
  return adapter.canQueueTurn?.(input) === true;
}

/**
 * Admit a follow-up into the provider's prompt queue. It deliberately does not
 * take the per-session operation lane: the running `sendTurn` owns that lane
 * until the provider is idle, and waiting for it is exactly the local queue
 * this replaces. The running turn schedules the idle park when it finishes.
 */
export function queueHarnessTurn(
  input: QueueTurnInput & { harness: HarnessId },
): Promise<string> {
  const adapter = getHarness(input.harness);
  if (!adapter?.live || adapter.queueTurn == null) {
    return Promise.reject(
      new Error(`${input.harness} cannot queue a follow-up while it works`),
    );
  }
  cancelIdlePark(input.sessionId);
  return adapter.queueTurn(input);
}

export async function cancelHarnessTurn(
  harness: HarnessId,
  sessionId: string,
): Promise<void> {
  const adapter = getHarness(harness);
  if (!adapter?.live) return;
  cancelIdlePark(sessionId);
  await adapter.cancelTurn(sessionId);
  scheduleIdlePark(harness, sessionId);
}

export function respondHarnessApproval(
  harness: HarnessId,
  sessionId: string,
  requestId: number,
  decision: ApprovalDecision,
): void {
  getHarness(harness)?.respondApproval(sessionId, requestId, decision);
}

export function respondHarnessQuestion(
  harness: HarnessId,
  sessionId: string,
  requestId: number,
  reply: UserQuestionReply,
): void {
  getHarness(harness)?.respondQuestion?.(sessionId, requestId, reply);
}

export function keepHarnessQuestionOpen(
  harness: HarnessId,
  sessionId: string,
  requestId: number,
): void {
  getHarness(harness)?.keepQuestionOpen?.(sessionId, requestId);
}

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

/** The provider's own saved permission rules ("allow always"). */
export async function listHarnessSavedPermissions(
  harness: HarnessId,
  input: { cwd: string },
): Promise<SavedPermission[]> {
  const adapter = getHarness(harness);
  if (!adapter?.listSavedPermissions) return [];
  return adapter.listSavedPermissions(input);
}

/** Drop one saved permission rule. */
export async function removeHarnessSavedPermission(
  harness: HarnessId,
  input: { cwd: string; id: string },
): Promise<void> {
  const adapter = getHarness(harness);
  if (!adapter?.removeSavedPermission) return;
  await adapter.removeSavedPermission(input);
}

/** The config the provider reads for a directory, in precedence order. */
export async function listHarnessConfig(
  harness: HarnessId,
  input: { cwd: string },
): Promise<ProviderConfigEntry[]> {
  const adapter = getHarness(harness);
  if (!adapter?.listConfig) return [];
  return adapter.listConfig(input);
}

/** The plugins the provider loaded for a directory. */
export async function listHarnessPlugins(
  harness: HarnessId,
  input: { cwd: string },
): Promise<ProviderPlugin[]> {
  const adapter = getHarness(harness);
  if (!adapter?.listPlugins) return [];
  return adapter.listPlugins(input);
}

/** Ask the provider whether a plugin has a newer version. */
export async function checkHarnessPluginUpdates(
  harness: HarnessId,
  input: { cwd: string; target?: string },
): Promise<ProviderPlugin[]> {
  const adapter = getHarness(harness);
  if (!adapter?.checkPluginUpdates) return [];
  return adapter.checkPluginUpdates(input);
}

/** Update the named plugins. */
export async function updateHarnessPlugins(
  harness: HarnessId,
  input: { cwd: string; targets: string[] },
): Promise<void> {
  const adapter = getHarness(harness);
  if (!adapter?.updatePlugins) return;
  await adapter.updatePlugins(input);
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

export type HarnessSessionReconcile = {
  state: "alive" | "missing" | "offline";
  active: boolean;
};

/**
 * Validate restored provider bindings after a restart, keyed by KernelCode
 * session id. Harnesses without the optional method (and entries without a
 * binding) resolve to nothing, which the caller must treat as "no result,
 * keep the binding": only `state: "missing"` may clear one.
 */
export async function reconcileHarnessSessions(
  entries: ReadonlyArray<{
    harness: HarnessId;
    sessionId: string;
    providerSessionId?: string;
    cwd: string;
  }>,
): Promise<Map<string, HarnessSessionReconcile>> {
  const results = new Map<string, HarnessSessionReconcile>();
  await Promise.all(
    entries.map(async (entry) => {
      const adapter = getHarness(entry.harness);
      const providerSessionId = entry.providerSessionId?.trim();
      if (!adapter?.reconcileSession || !providerSessionId) return;
      try {
        const result = await adapter.reconcileSession({
          sessionId: entry.sessionId,
          providerSessionId,
          cwd: entry.cwd,
        });
        results.set(entry.sessionId, result);
      } catch {
        // A failed check never clears a binding; treat it as unreachable.
        results.set(entry.sessionId, { state: "offline", active: false });
      }
    }),
  );
  return results;
}

export async function generateHarnessTitle(
  harness: HarnessId,
  input: TitleInput,
): Promise<GeneratedSessionTitle | null> {
  const adapter = getHarness(harness);
  if (!adapter?.generateTitle) return null;
  return adapter.generateTitle(input);
}

export async function generateHarnessCommitMessage(
  harness: HarnessId,
  cwd: string,
  signal?: AbortSignal,
  paths?: readonly string[],
): Promise<string> {
  const adapter = requireHarness(harness);
  if (!adapter.generateCommitMessage) {
    throw new Error(`${harness} does not support commit message generation`);
  }
  signal?.throwIfAborted();
  return paths === undefined
    ? adapter.generateCommitMessage(cwd, signal)
    : adapter.generateCommitMessage(cwd, signal, paths);
}

export async function generateHarnessPrContent(
  harness: HarnessId,
  cwd: string,
): Promise<(PrContent & { base: string; head: string }) | null> {
  const adapter = getHarness(harness);
  if (!adapter?.generatePrContent) return null;
  return adapter.generatePrContent(cwd);
}

export async function generateHarnessBranchName(
  harness: HarnessId,
  cwd: string,
  message: string,
): Promise<string | null> {
  const adapter = getHarness(harness);
  if (!adapter?.generateBranchName) return null;
  return adapter.generateBranchName(cwd, message);
}
