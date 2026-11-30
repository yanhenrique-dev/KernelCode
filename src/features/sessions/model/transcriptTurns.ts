import type { Translate } from "../../../shared/lib/locale";
import { monoSpawnedSessions } from "../../monos/model/monoSpawnedSessions";
import type { MessageDelivery } from "../../monos/model/monoMessaging";
import type { Block, MonoSpawnedSession } from "./session";
import {
  isProseBlock,
  monoTurnLatestStart,
  opensNewStretch,
  type TurnItem,
} from "./transcriptActivity";

/** Whether a prompt was sent so recently that its rise has not played yet. */
const PROMPT_JUST_SENT_MS = 1500;

export function lastUserBlockId(
  blocks: Block[],
  managed = false,
): string | undefined {
  return turnUserBlock(blocks, managed)?.id;
}

/**
 * The turn's own duration. It is stamped on the message that opened the turn,
 * not on a follow-up that joined it later.
 */
export function turnDuration(blocks: Block[]): number | undefined {
  let total: number | undefined;
  for (const block of blocks) {
    if (block.role === "user" && block.durationMs != null)
      total = (total ?? 0) + block.durationMs;
  }
  return total;
}

export function turnUserBlock(
  blocks: Block[],
  managed = false,
): Block | undefined {
  for (let i = blocks.length - 1; i >= 0; i--) {
    const block = blocks[i];
    if (block.role === "user" && (managed || !block.internal)) return block;
  }
  return undefined;
}

/**
 * Whether a Mono turn that ended in only a reaction stacks into the next
 * one: the next turn opens with a message of the user's own, in the same
 * stretch of time.
 */
export function stacksAfterReaction(
  turn: Block[],
  next: Block[] | undefined,
  daySeparators: boolean,
): boolean {
  const start = next?.[0];
  return (
    !!start &&
    turn.some((block) => !!block.monoReaction) &&
    start.role === "user" &&
    !start.internal &&
    !start.monoHabit &&
    !(
      daySeparators &&
      start.startedAt != null &&
      opensNewStretch(start.startedAt, monoTurnLatestStart(turn))
    )
  );
}

export function monoTurnUserBlock(
  blocks: Block[],
  deliveries?: ReadonlyMap<string, MessageDelivery>,
): Block | undefined {
  for (let index = blocks.length - 1; index >= 0; index--) {
    const block = blocks[index];
    if (
      block.role === "user" &&
      block.startedAt != null &&
      !deliveries?.has(block.id)
    )
      return block;
  }
  return blocks.find((block) => block.role === "user");
}

export function sumDurations(
  durations: (number | undefined)[],
): number | undefined {
  const known = durations.filter((ms): ms is number => ms != null);
  return known.length ? known.reduce((total, ms) => total + ms, 0) : undefined;
}

export function userTurnCount(blocks: Block[], managed = false): number {
  return blocks.filter(
    (block) => block.role === "user" && (managed || !block.internal),
  ).length;
}

/** Whether `block` is a prompt sent so recently that its rise has not played. */
export function justSent(block: Block | undefined): boolean {
  const at = block?.sentAt ?? block?.startedAt;
  return at != null && Date.now() - at < PROMPT_JUST_SENT_MS;
}

export function backgroundLabel(tasks: string[], t: Translate): string {
  return tasks.length === 1
    ? t("transcript.background_label")
    : t("transcript.background_tasks", { count: tasks.length });
}

/**
 * Where a turn's launched sessions go: each after the first reply that came
 * after its launch, so a Mono reporting back later in the same turn writes
 * below them, as it happened. A launch no reply has followed goes at the end.
 */
export function launchAnchors(
  items: readonly TurnItem[],
  launches: readonly MonoSpawnedSession[],
): {
  afterItem: Map<number, MonoSpawnedSession[]>;
  atEnd: MonoSpawnedSession[];
} {
  const afterItem = new Map<number, MonoSpawnedSession[]>();
  const atEnd: MonoSpawnedSession[] = [];
  if (launches.length === 0) return { afterItem, atEnd };
  const launched = items.map((item) =>
    monoSpawnedSessions(
      item.type === "block" ? [item.block] : item.blocks,
      launches,
    ).map((entry) => entry.sessionId),
  );
  for (const launch of launches) {
    // The tool call that started it; the prompt also lists it, as a fallback.
    const isPrompt = (index: number) => {
      const item = items[index];
      return item.type === "block" && item.block.role === "user";
    };
    const has = (index: number) => launched[index].includes(launch.sessionId);
    let at = items.findIndex((_, index) => has(index) && !isPrompt(index));
    if (at < 0) at = items.findIndex((_, index) => has(index));
    const reply =
      at < 0
        ? -1
        : items.findIndex(
            (item, index) =>
              index > at && item.type === "block" && isProseBlock(item.block),
          );
    if (reply < 0) atEnd.push(launch);
    else afterItem.set(reply, [...(afterItem.get(reply) ?? []), launch]);
  }
  return { afterItem, atEnd };
}

export function turnItemKey(item: TurnItem): string {
  return item.type === "block" ? item.block.id : item.blocks[0].id;
}
