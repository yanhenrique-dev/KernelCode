import type { Block } from "./session";
import { isProseBlock } from "./transcriptBlocks";

/**
 * User turns, with handoffs and habit updates sitting on their own row. `managed` is for
 * a worker's own transcript, where the app-written turns are the orchestrator
 * talking to it — the whole prompt side of that conversation, and the only
 * thing its replies are answering.
 */
export function groupTurns(blocks: Block[], managed = false): Block[][] {
  return groupTranscriptTurns(blocks, managed, false, true);
}

function groupTranscriptTurns(
  blocks: Block[],
  managed: boolean,
  retainCompletionPrompts: boolean,
  mergeJoinedPrompts = false,
): Block[][] {
  const turns: Block[][] = [];
  let current: Block[] = [];
  for (const block of blocks) {
    // A turn the app wrote to keep an orchestration moving is not a user
    // message. Dropping it here folds the reply into the turn above, so an
    // attended run reads as one conversation.
    if (block.internal && !managed) {
      if (isMonoCompletionPrompt(block)) {
        if (current.length > 0) turns.push(current);
        // Mono replies need a stable turn before their first output arrives.
        // Keep the hidden prompt as its identity and timing, not visible text.
        current = retainCompletionPrompts ? [block] : [];
      }
      continue;
    }
    if (block.role === "handoff" || block.monoHabit) {
      if (current.length > 0) turns.push(current);
      turns.push([block]);
      current = [];
      continue;
    }
    if (block.role === "user" && current.length > 0) {
      // A message that joined a running turn before the agent answered is
      // still part of that turn. Its answer lands after the earlier one, so
      // splitting here would fold the first answer under the second prompt.
      const joinsUnansweredTurn =
        mergeJoinedPrompts &&
        block.sentAt != null &&
        block.startedAt == null &&
        !current.some(isProseBlock);
      if (!joinsUnansweredTurn) {
        turns.push(current);
        current = [];
      }
    }
    current.push(block);
  }
  if (current.length > 0) turns.push(current);
  return turns;
}

/**
 * A message sent mid-turn after the agent answered opens a turn of its own in
 * `groupTurns`, but it joined the turn already running: when that turn started.
 */
export function joinedTurnStart(
  turns: Block[][],
  index: number,
): number | undefined {
  for (let i = index; i >= 0; i--) {
    const first = turns[i]?.[0];
    if (first?.role !== "user") return undefined;
    if (first.startedAt != null) return first.startedAt;
    if (first.sentAt == null) return undefined;
  }
  return undefined;
}

/** The hidden turn the app writes when a session a Mono launched finishes. */
export function isMonoCompletionPrompt(block: Block): boolean {
  // Older completion deliveries lost their marker but kept the receipt ID.
  return (
    !!block.internal &&
    (!!block.monoSessionCompletion ||
      (block.role === "user" &&
        !!block.appRequestId?.startsWith("mono-completion-")))
  );
}

/** A message this long after the one before gets its own day and time. */
const STRETCH_GAP = 60 * 60 * 1000;

/** Whether a turn starts a new stretch: the first, a new day or after a break. */
export function opensNewStretch(at: number, previousAt?: number): boolean {
  if (previousAt == null) return true;
  return (
    at - previousAt > STRETCH_GAP ||
    new Date(at).toDateString() !== new Date(previousAt).toDateString()
  );
}

/** When the latest run in a Mono turn started, for measuring the gap after it. */
export function monoTurnLatestStart(turn: Block[]): number | undefined {
  let latest = turn[0].monoHabit?.at ?? turn[0].startedAt;
  for (const block of turn) {
    if (
      block.role === "user" &&
      block.startedAt != null &&
      (latest == null || block.startedAt > latest)
    )
      latest = block.startedAt;
  }
  return latest;
}

/**
 * The Mono chat's turns. A reply the Mono sends on its own, after a session it
 * launched finishes, continues the message above it: one header, one answer,
 * one set of actions. Only a new stretch, which gets its own day and time,
 * starts a fresh message.
 */
export function groupMonoChatTurns(
  blocks: Block[],
  managed = false,
): Block[][] {
  const groups: Block[][] = [];
  for (const turn of groupMonoTurns(blocks, managed)) {
    const previous = groups[groups.length - 1];
    const at = turn[0].startedAt;
    if (
      previous &&
      !previous[0].monoHabit &&
      previous[0].role !== "handoff" &&
      isMonoCompletionPrompt(turn[0]) &&
      (at == null || !opensNewStretch(at, monoTurnLatestStart(previous)))
    ) {
      previous.push(...turn);
    } else groups.push(turn);
  }
  return groups;
}

/** The runs a merged Mono turn holds, each opened by its own prompt. */
export function monoTurnRuns(turn: Block[]): Block[][] {
  const runs: Block[][] = [];
  turn.forEach((block, index) => {
    if (
      index === 0 ||
      (isMonoCompletionPrompt(block) && block.startedAt != null)
    )
      runs.push([block]);
    else runs[runs.length - 1].push(block);
  });
  return runs;
}

/** Follow-ups belong to one conversation burst even when work lands between them. */
export function groupMonoTurns(blocks: Block[], managed = false): Block[][] {
  const groups: Block[][] = [];
  for (const turn of groupTranscriptTurns(blocks, managed, true)) {
    const previous = groups[groups.length - 1];
    if (
      previous?.[0].role === "user" &&
      turn[0].role === "user" &&
      turn[0].sentAt != null &&
      turn[0].startedAt == null
    ) {
      previous.push(...turn);
    } else groups.push([...turn]);
  }
  return groups;
}
