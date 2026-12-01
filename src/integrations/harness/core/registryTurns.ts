import type {
  HarnessId,
  RuntimeMode,
} from "../../../features/sessions/model/session";
import type { UserQuestionReply } from "../../../features/sessions/model/userQuestion";
import { invokeCommand } from "../../../platform/tauri/commands";
import { invoke, isTauri } from "../../../platform/tauri/invoke";
import type {
  ApprovalDecision,
  CompactContextInput,
  QueueTurnInput,
  QueueTurnPreflight,
  RewindLastTurnInput,
  RewindLastTurnResult,
  SendTurnInput,
  SteerTurnInput,
} from "./types";
import type { RunCommandInput } from "./harnessAdapter";
import { getHarness, requireHarness } from "./harnessAdapter";
import { cancelIdlePark, scheduleIdlePark } from "./idlePark";
import {
  activeTurnSessions,
  queueSessionOperation,
  queueSteerOperation,
} from "./sessionQueue";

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
