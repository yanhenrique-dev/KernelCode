import type {
  RuntimeMode,
  TurnMetrics,
} from "../../../../features/sessions/model/session";
import type {
  UserQuestion,
  UserQuestionReply,
} from "../../../../features/sessions/model/userQuestion";
import type { ApprovalDecision, HarnessEvent } from "../../core/types";
import type { OpenCodeClient } from "./opencodeClient";
import type { OpenCodePart } from "./opencodeProtocol";
import type {
  OpenCodeV2InboxOutcome,
  OpenCodeV2InboxTracker,
} from "./opencodeV2Events";

export type PendingApproval = {
  id: string;
  /** `settled` means another client answered it; the local UI just closes. */
  resolve: (decision: ApprovalDecision | "settled") => void;
};

export type PendingQuestion = {
  id: string;
  questions: UserQuestion[];
  resolve: (reply: UserQuestionReply | { kind: "settled" }) => void;
};

export type Live = {
  /** KernelCode session the live belongs to; keys liveByThread/resumeByThread. */
  threadId: string;
  client: OpenCodeClient;
  openCodeSessionId: string;
  cwd: string;
  runtimeMode: RuntimeMode;
  planning: boolean;
  onEvent: (event: HarnessEvent) => void;
  approvals: Map<number, PendingApproval>;
  questions: Map<number, PendingQuestion>;
  visibleQuestionId: number | null;
  nextApprovalUiId: number;
  sessionParentById: Map<string, string | undefined>;
  /** Child session id -> the agent tool row that spawned it. */
  subagentSessions: Map<string, string>;
  subagentModels: Map<string, string>;
  /** Child parts that arrived before their row was known. */
  pendingSubagent: Map<string, OpenCodePart[]>;
  /** Background shells running in this live's directory: id -> command. */
  runningShells: Map<string, string>;
  /** Last event seen on the stream, used to avoid parking mid-activity. */
  lastEventAt: number;
  partById: Map<string, OpenCodePart>;
  /** Step metadata by assistant message id, until the step ends. */
  messageInfoById: Map<string, Record<string, unknown>>;
  emittedTextByPartId: Map<string, string>;
  messageRoleById: Map<string, "user" | "assistant" | "hidden">;
  turnMetricsByMessageId: Map<string, TurnMetrics>;
  /** Prompt size of the session's first measured response, before compaction. */
  baselineTokens?: number;
  /** Last context level shown to the UI, used to keep estimates monotonic. */
  lastContextUsed?: number;
  /**
   * Bumped for every measured context reading. A compaction estimate that
   * resolves after a fresh measurement yields to it instead of overwriting it.
   */
  contextEpoch: number;
  cancelled: boolean;
  muteUpdates: boolean;
  turns: Promise<void>;
  turnDone: (() => void) | null;
  turnFailed: ((error: Error) => void) | null;
  turnEndPending: boolean;
  activeTurn: boolean;
  inbox: OpenCodeV2InboxTracker;
  /**
   * The v2 prompt or compaction whose completion the current latch waits
   * for. `id` is unset until the server admits it; `uncorrelated` marks an
   * admission that returned no id, so the next completion has to count.
   */
  awaitedInbox: {
    kind: "turn" | "compaction";
    id?: string;
    uncorrelated?: boolean;
    early?: OpenCodeV2InboxOutcome;
  } | null;
  /** Grace period for a terminal event whose delivery frame was dropped. */
  inboxGraceTimer?: ReturnType<typeof setTimeout>;
  /** Re-armed watchdog that fails a turn after a long silence. */
  turnWatchdog?: ReturnType<typeof setInterval>;
};

export type Resume = {
  sessionId: string;
  cwd: string;
};

/** A live must not grow its per-event maps without bound over a long session. */
export const MAX_TRACKED_PARENTS = 512;
export const MAX_TURN_METRICS = 256;

const TURN_STALL_MS = 10 * 60_000;
const TURN_STALL_CHECK_MS = 30_000;

export const liveByThread = new Map<string, Live>();
export const resumeByThread = new Map<string, Resume>();
export const cancelledThreads = new Set<string>();
// Keep preflight rejections across transport stops, but never rewind an older
// server turn for a prompt that was rejected locally.
export const unsubmittedTurns = new Map<string, symbol>();

export function stopTurnWatchdog(live: Live): void {
  if (live.turnWatchdog !== undefined) {
    clearInterval(live.turnWatchdog);
    live.turnWatchdog = undefined;
  }
}

/**
 * Fail a turn that has gone silent instead of leaving `busy` latched forever.
 * The check is activity-based, so a long but live tool call does not trip it.
 */
export function armTurnWatchdog(live: Live, isCurrent: () => boolean): void {
  stopTurnWatchdog(live);
  live.lastEventAt = Date.now();
  live.turnWatchdog = setInterval(() => {
    if (!isCurrent()) {
      stopTurnWatchdog(live);
      return;
    }
    if (Date.now() - live.lastEventAt < TURN_STALL_MS) return;
    stopTurnWatchdog(live);
    live.turnFailed?.(
      new Error("OpenCode turn stalled: no stream activity"),
    );
  }, TURN_STALL_CHECK_MS);
}

export function finishActiveTurn(
  live: Live,
  extraEvents: HarnessEvent[] = [],
): void {
  stopTurnWatchdog(live);
  live.turnEndPending = false;
  live.activeTurn = false;
  for (const event of extraEvents) live.onEvent(event);
  const done = live.turnDone;
  const failed = live.turnFailed;
  live.turnDone = null;
  live.turnFailed = null;
  if (done) {
    done();
    return;
  }
  if (!failed) live.turnEndPending = true;
}

export function settlePendingTurn(live: Live): void {
  if (!live.turnEndPending || !live.turnDone) return;
  finishActiveTurn(live);
}

/** Exported for tests. */
export function __openCodeTestReset(): void {
  liveByThread.clear();
  resumeByThread.clear();
  cancelledThreads.clear();
  unsubmittedTurns.clear();
}
