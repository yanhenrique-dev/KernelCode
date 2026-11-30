import type { Block } from "./session";
import {
  isActivityBlock,
  isProseBlock,
  isThinkingBlock,
  isToolBlock,
} from "./transcriptBlocks";
import { isSubagentBlock } from "./transcriptSubagents";
import {
  isHiddenTool,
  needsApproval,
  toolCallState,
} from "./transcriptToolActivity";

export type TurnItem =
  | { type: "block"; block: Block }
  | { type: "activity"; blocks: Block[] }
  /** Delegated runs spawned together, kept out of the folding work trail. */
  | { type: "subagents"; blocks: Block[] };

/**
 * Fold contiguous runs of tool calls and reasoning into activity groups.
 * Assistant prose always stands on its own, including progress updates between
 * groups, so the readable transcript never disappears into activity chrome.
 *
 * A settled turn puts every kind of process into the trail: interjections and
 * delegated runs, which keep their own rows while the turn is live so the
 * reader sees them land and knows where to watch, fold in once there is
 * nothing left to watch — what remains is the prompt, the work, and the answer.
 */
export function groupTurnItems(
  blocks: Block[],
  options?: { settled?: boolean },
): TurnItem[] {
  const settled = options?.settled ?? false;
  const visible = withoutSupersededInitialThinking(
    blocks.filter(
      (block) => !isIgnoredTurnBlock(block) && !isHiddenTool(block),
    ),
  );
  const items: TurnItem[] = [];
  let activity: Block[] = [];
  const flush = () => {
    if (activity.length > 0) {
      items.push({ type: "activity", blocks: activity });
    }
    activity = [];
  };
  visible.forEach((block) => {
    // Delegated runs keep their own rows while the turn is live. Their row is
    // the one thing in a turn that has to stay put: it is where the user goes
    // to watch, and the trail around it folds and re-folds while the subagent
    // is still going. Once the turn settles they are work like any other call
    // — except one that died: a failed run keeps its own row under the fold,
    // where it opens itself onto the reason rather than folding out of sight.
    if (
      isSubagentBlock(block) &&
      (!settled || toolCallState(block) === "rejected")
    ) {
      flush();
      const last = items[items.length - 1];
      if (last?.type === "subagents") last.blocks.push(block);
      else items.push({ type: "subagents", blocks: [block] });
      return;
    }
    if (isActivityBlock(block) || (settled && !!block.interjection)) {
      activity.push(block);
      return;
    }
    flush();
    items.push({ type: "block", block });
  });
  flush();
  return items;
}

/**
 * A Mono keeps its process, including the opening message, in the activity
 * trail. Live prose stays there until the user joins the running turn; replies
 * after a delivered follow-up stay visible even when more work arrives.
 * Settling reveals the trailing reply for uninterrupted turns.
 * Cards, notices and interjections keep their
 * own rows, and work resumed after a yielded reply does not absorb that reply.
 */
export function groupMonoTurnItems(
  blocks: Block[],
  options?: { live?: boolean; undeliveredMessageIds?: ReadonlySet<string> },
): TurnItem[] {
  // Read the original order before moving user bubbles above the work. Once
  // the user joins in, hiding subsequent replies makes a delivered message
  // look ignored. Queued or failed messages have not reached the agent yet.
  const followUpReplies = new Set<string>();
  let interactive = false;
  for (const block of blocks) {
    if (
      block.role === "user" &&
      block.sentAt != null &&
      block.startedAt == null &&
      !block.internal &&
      !block.draft &&
      !options?.undeliveredMessageIds?.has(block.id)
    )
      interactive = true;
    if (interactive && isProseBlock(block)) followUpReplies.add(block.id);
  }
  // Keep the user's messages together above the work, without mutating history.
  const items = groupTurnItems([
    ...blocks.filter((block) => block.role === "user"),
    ...blocks.filter((block) => block.role !== "user"),
  ]);
  const start = items.findIndex(
    (item) => item.type !== "block" || item.block.role !== "user",
  );
  if (start < 0) return items;
  let end = -1;
  const boundary = yieldedAt(items);
  for (let index = start; index < items.length; index += 1) {
    const item = items[index];
    // Status pings after an answer are not new work that should absorb it.
    if (
      item.type !== "block"
        ? item.blocks.some(
            (block) => isToolBlock(block) || isThinkingBlock(block),
          )
        : isToolBlock(item.block) || (options?.live && isProseBlock(item.block))
    )
      end = index;
  }
  if (end < start) return items;

  const grouped: TurnItem[] = [];
  let work: Block[] = [];
  const flush = () => {
    if (work.length) grouped.push({ type: "activity", blocks: work });
    work = [];
  };
  items.forEach((item, index) => {
    if (
      index >= start &&
      index <= end &&
      !(item.type === "block" && followUpReplies.has(item.block.id)) &&
      // A reply already delivered before background work resumed stays put.
      !(boundary < items.length && index === boundary - 1) &&
      (item.type !== "block" ||
        isProseBlock(item.block) ||
        isToolBlock(item.block))
    ) {
      work.push(...(item.type === "block" ? [item.block] : item.blocks));
    } else {
      flush();
      grouped.push(item);
    }
  });
  flush();
  return grouped;
}

/**
 * Some harnesses publish private reasoning before their first assistant text.
 * Keep it around only while that text has not arrived; if a tool starts first,
 * the reasoning belongs to that activity group and remains visible there.
 */
function withoutSupersededInitialThinking(blocks: Block[]): Block[] {
  let start = 0;
  while (
    start < blocks.length &&
    (blocks[start].role === "user" || blocks[start].role === "system")
  ) {
    start += 1;
  }

  let end = start;
  while (end < blocks.length && isThinkingBlock(blocks[end])) end += 1;
  if (end === start) return blocks;

  const following = blocks.slice(end);
  const proseIndex = following.findIndex(isProseBlock);
  if (proseIndex < 0) return blocks;
  const toolIndex = following.findIndex(isToolBlock);
  if (toolIndex >= 0 && toolIndex < proseIndex) return blocks;

  return [...blocks.slice(0, start), ...blocks.slice(end)];
}

/** The leading reasoning-only activity shown before the first response arrives. */
export function initialThinkingIndex(items: TurnItem[]): number {
  for (let index = 0; index < items.length; index += 1) {
    const item = items[index];
    if (
      item.type === "block" &&
      (item.block.role === "user" || item.block.role === "system")
    ) {
      continue;
    }
    if (
      item.type === "activity" &&
      item.blocks.length > 0 &&
      item.blocks.every(isThinkingBlock)
    ) {
      return index;
    }
    return -1;
  }
  return -1;
}

function isIgnoredTurnBlock(block: Block): boolean {
  // Keep thinking as a step in the group, so a long think does not read as
  // the agent having stalled.
  if (block.role === "reasoning") return !block.text.trim();
  return block.role === "assistant" && !block.text.trim();
}

/** Text the user actually reads: assistant prose, tasks, and plans, not tool chrome. */
export function turnCopyText(blocks: Block[]): string {
  return blocks
    .filter(
      (block) =>
        block.role === "assistant" ||
        block.role === "tasks" ||
        block.role === "plan",
    )
    .map((block) => block.text.replace(/\r\n?/g, "\n").trim())
    .filter(Boolean)
    .join("\n\n");
}

/**
 * The activity group a settled turn hangs its "Worked for" line on: the last
 * one, which sits right above the final answer.
 */
export function lastActivityIndex(items: TurnItem[]): number {
  for (let index = items.length - 1; index >= 0; index -= 1) {
    if (items[index].type === "activity") return index;
  }
  return -1;
}

/** True while a tool in this turn is still running or waiting on the user. */
export function activityStillRunning(blocks: Block[]): boolean {
  return blocks.some(
    (block) =>
      (isToolBlock(block) &&
        !isHiddenTool(block) &&
        toolCallState(block) === "pending") ||
      needsApproval(block),
  );
}

/**
 * Where the fold has to stop: the first group of background rows, which sits
 * right under the message the agent yielded with. The whole turn when there
 * is none.
 */
export function yieldedAt(items: TurnItem[]): number {
  const index = items.findIndex((item, at) => {
    const before = items[at - 1];
    return (
      item.type === "activity" &&
      item.blocks.some((block) => !!block.tool?.background) &&
      before?.type === "block" &&
      isProseBlock(before.block)
    );
  });
  return index < 0 ? items.length : index;
}
