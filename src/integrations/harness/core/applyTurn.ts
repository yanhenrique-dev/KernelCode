import type { Block, Session } from "../../../features/sessions/model/session";
import { harnessMessage } from "./messages";
import { appendBlock, isBareProseStream } from "./applyStreams";
import {
  settleOpenTaskList,
  settleTaskListsForTurn,
  stopTaskListProgress,
} from "./applyTasks";
import type { HarnessEvent } from "./types";

export function stopStreaming(session: Session, endedAt = Date.now()): Session {
  // Background commands outlive the turn that started them, and the fold line
  // keeps naming them until the shell exits. Snapshots that cannot know the
  // shell survived (quit, window restore) clear the list themselves.
  const settled = settlePendingApprovals(session);
  return {
    ...settled,
    busy: false,
    compacting: false,
    turnReady: false,
    pendingQuestion: undefined,
    blocks: stampTurnDuration(
      settled.blocks
        .filter((block) => !isBareProseStream(block))
        .map(stopBlockProgress)
        .map(settleOpenTaskList),
      endedAt,
    ),
  };
}

function applyTurnEnded(
  session: Session,
  event: Extract<HarnessEvent, { type: "turn.ended" }>,
): Session {
  const next = settleTaskListsForTurn(session, event.providerTurnId);
  const notice = turnEndNotice(event.reason);
  if (!notice) return next;
  return appendBlock(next, {
    id: crypto.randomUUID(),
    role: "system",
    text: notice.text,
    ...(notice.interrupt ? { notice: "interrupt" as const } : {}),
  });
}

/**
 * A provider can end a turn without the model finishing: the output ceiling,
 * a policy block, or another client cancelling it. Those are not successful
 * completions, so the turn says what happened instead of reading as done.
 */
function turnEndNotice(
  reason: string,
): { text: string; interrupt?: boolean } | null {
  if (reason === "max-tokens") {
    return { text: harnessMessage("session.turn_end.max_tokens") };
  }
  if (reason === "blocked") {
    return { text: harnessMessage("session.turn_end.blocked") };
  }
  if (reason === "aborted" || reason === "interrupted") {
    return {
      text: harnessMessage("session.turn_end.aborted"),
      interrupt: true,
    };
  }
  return null;
}

/**
 * Approval request ids are live only for the turn that produced them. Once
 * that turn has stopped (or a later turn is about to start), leaving one
 * undecided makes its old Allow/Deny controls and notification actionable
 * even though the harness can no longer receive the response.
 */
function settlePendingApprovals(session: Session): Session {
  let changed = false;
  const blocks = session.blocks.flatMap((block) => {
    if (!block.approval || block.approval.decided) return [block];
    changed = true;
    if (block.role === "approval") return [];
    const status = block.tool?.status?.toLowerCase() ?? "";
    const toolFinished =
      status === "completed" ||
      status === "success" ||
      status === "failed" ||
      status === "error" ||
      status === "cancelled" ||
      status === "canceled";
    return [
      {
        ...block,
        streaming: false,
        ...(block.tool && !toolFinished
          ? { tool: { ...block.tool, status: "cancelled" } }
          : {}),
        approval: { ...block.approval, decided: "cancelled" as const },
      },
    ];
  });
  return changed ? { ...session, blocks } : session;
}

/**
 * A terminal provider failure also settles work whose final tool event was
 * lost with the transport. Leaving those calls `in_progress` hides the real
 * failure behind a neutral completed-turn summary.
 */
function failStreaming(session: Session): Session {
  const openTools = new Set(
    session.blocks.flatMap((block) => {
      if (block.role !== "tool" && block.role !== "approval") return [];
      const status = block.tool?.status?.toLowerCase() ?? "";
      return block.streaming ||
        status === "in_progress" ||
        status === "pending" ||
        status === "running"
        ? [block.id]
        : [];
    }),
  );
  const stopped = stopStreaming(session);
  return {
    ...stopped,
    blocks: stopped.blocks.map((block) => {
      const open = openTools.has(block.id);
      const pendingApproval = !!block.approval && !block.approval.decided;
      if (!open && !pendingApproval) return block;
      return {
        ...block,
        streaming: false,
        ...(block.tool && open
          ? { tool: { ...block.tool, status: "failed" } }
          : {}),
        ...(block.approval && !block.approval.decided
          ? { approval: { ...block.approval, decided: "cancelled" as const } }
          : {}),
      };
    }),
  };
}

function stopBlockProgress(block: Block): Block {
  let stopped = block.streaming ? { ...block, streaming: false } : block;
  if (stopped.orchestration?.status === "planning") {
    stopped = {
      ...stopped,
      orchestration: {
        ...stopped.orchestration,
        status: "invalid",
        error: harnessMessage("harness.planning_interrupted"),
      },
    };
  }
  if (stopped.role === "plan" && stopped.plan?.status === "streaming") {
    stopped = {
      ...stopped,
      plan: {
        ...stopped.plan,
        status: "ready",
        originalText: stopped.text,
        edited: false,
      },
    };
  }
  return stopTaskListProgress(stopped) ?? stopped;
}

function stampTurnDuration(blocks: Block[], endedAt: number): Block[] {
  let lastUser = -1;
  for (let i = blocks.length - 1; i >= 0; i--) {
    const block = blocks[i];
    // A message sent mid-turn joined it; the turn is timed from its start.
    if (block.role === "user" && block.sentAt != null) continue;
    if (block.role === "user") {
      lastUser = i;
      break;
    }
  }
  if (lastUser < 0) return blocks;
  const user = blocks[lastUser];
  if (user.durationMs != null || user.startedAt == null) return blocks;
  const next = blocks.slice();
  next[lastUser] = {
    ...user,
    durationMs: Math.max(0, endedAt - user.startedAt),
  };
  return next;
}

export { applyTurnEnded, failStreaming, settlePendingApprovals };
