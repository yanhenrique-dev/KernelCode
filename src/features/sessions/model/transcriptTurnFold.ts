import type { Translate } from "../../../shared/lib/locale";
import type { MonoLook } from "../../monos/model/mono";
import type { Block } from "./session";
import {
  firstFoldableIndex,
  foldableWork,
  foldedBlocks,
  needsApproval,
  workSummaryLine,
  type TurnItem,
  type WorkFold,
} from "./transcriptActivity";
import { stacksAfterReaction } from "./transcriptTurns";

export type TranscriptFoldEntry = { entry: TurnItem; index: number };

/**
 * The branches of a fold title, before they become React nodes. Keeping the
 * choice here lets the model stay free of JSX while the header only maps it.
 */
export type TranscriptFoldTitle =
  | { kind: "agent"; name?: string }
  | {
      kind: "live";
      startedAt?: number;
      paused: boolean;
      waitingLabel?: string;
      background: string[];
      modelName?: string;
    }
  | { kind: "signed"; name: string }
  | { kind: "duration"; durationMs: number; modelName?: string }
  | { kind: "inline"; name: string }
  | { kind: "summary"; text: string };

/** The turn facts the fold placement and item search read. */
export type TurnFoldInput = {
  turn: Block[];
  items: TurnItem[];
  turns: Block[][];
  absoluteIndex: number;
  inlineWork: boolean;
  daySeparators: boolean;
  habit?: Block["monoHabit"];
  standaloneReply: boolean;
  live: boolean;
  durationMs?: number;
  openWork: Record<string, boolean>;
  searchCurrent: string | null;
};

export type TurnFold = {
  fold?: WorkFold;
  foldWork: TranscriptFoldEntry[];
  foldSubagents: TranscriptFoldEntry[];
  summarizedWork: Block[];
  reactedOnly: boolean;
  showFoldLine: boolean;
  firstWork: number;
  foldLineAt: number;
  stacksIntoNextTurn: boolean;
  stackedOnPreviousTurn: boolean;
  workOpen: boolean;
  monoHeaderSearchCurrent: boolean;
};

/**
 * Where a turn's work folds, what the fold holds, whether its row stacks into
 * its neighbours, and whether the search target sits in the fold's items.
 */
export function deriveTurnFold({
  turn,
  items,
  turns,
  absoluteIndex,
  inlineWork,
  daySeparators,
  habit,
  standaloneReply,
  live,
  durationMs,
  openWork,
  searchCurrent,
}: TurnFoldInput): TurnFold {
  const fold = inlineWork ? undefined : foldableWork(items);
  const folded = fold ? foldedBlocks(items, fold) : [];
  const summarizedWork = inlineWork
    ? items.flatMap((item) => (item.type === "block" ? [] : item.blocks))
    : folded;
  // A Mono that only reacted answered on the message itself.
  const reactedOnly =
    inlineWork &&
    !live &&
    items.every(
      (item) => item.type === "block" && item.block.role === "user",
    ) &&
    items.some((item) => item.type === "block" && !!item.block.monoReaction);
  const showFoldLine =
    !reactedOnly &&
    (!!habit ||
      standaloneReply ||
      live ||
      durationMs != null ||
      (inlineWork
        ? items.some(
            (item) => item.type !== "block" || item.block.role !== "user",
          )
        : !!fold));
  // It sits where the work starts, from before there is any: the row is there
  // from the first token, so nothing shoves the answer down when the turn
  // folds.
  const firstWork =
    habit || standaloneReply
      ? 0
      : inlineWork
        ? items.findIndex(
            (item) => item.type !== "block" || item.block.role !== "user",
          )
        : firstFoldableIndex(items);
  const foldLineAt = fold
    ? fold.start
    : firstWork >= 0
      ? firstWork
      : items.length;
  // A reaction hides the reply between two messages, so the next turn's
  // message stacks onto this one as if nothing came between.
  const stacksIntoNextTurn =
    reactedOnly &&
    stacksAfterReaction(turn, turns[absoluteIndex + 1], daySeparators);
  const previousTurn = turns[absoluteIndex - 1];
  const stackedOnPreviousTurn =
    inlineWork &&
    !!previousTurn &&
    previousTurn.every((block) => block.role === "user") &&
    stacksAfterReaction(previousTurn, turn, daySeparators);
  const foldEntries = fold
    ? items.slice(fold.start, fold.end + 1).map((entry, offset) => ({
        entry,
        index: fold.start + offset,
      }))
    : [];
  const foldWork = foldEntries.filter(
    ({ entry }) => entry.type !== "subagents",
  );
  const foldSubagents = foldEntries.filter(
    ({ entry }) => entry.type === "subagents",
  );
  // A turn id is provider data: `__proto__` must not borrow a value from
  // Object.prototype and open a fold that was never toggled.
  const turnId = turn[0].id;
  const workOpen = Object.hasOwn(openWork, turnId) ? openWork[turnId] : false;
  const monoHeaderSearchCurrent =
    turn.some((block) => block.id === searchCurrent) &&
    !items.some((item) =>
      item.type === "block"
        ? item.block.id === searchCurrent
        : item.blocks.some(
            (block) => block.id === searchCurrent && needsApproval(block),
          ),
    );

  return {
    fold,
    foldWork,
    foldSubagents,
    summarizedWork,
    reactedOnly,
    showFoldLine,
    firstWork,
    foldLineAt,
    stacksIntoNextTurn,
    stackedOnPreviousTurn,
    workOpen,
    monoHeaderSearchCurrent,
  };
}

/** The turn facts the status line speaks from. */
export type FoldTitleInput = {
  habit?: Block["monoHabit"];
  standaloneReply: boolean;
  workingTitle: boolean;
  startedAt?: number;
  waitingForApproval: boolean;
  managed: boolean;
  pendingQuestion: boolean;
  t: Translate;
  background: string[];
  agentName?: string;
  agentMascot?: Pick<MonoLook, "mascot" | "color">;
  turnModelName?: string;
  durationMs?: number;
  inlineWork: boolean;
  summarizedWork: Block[];
};

/**
 * What the turn's one status row says: the agent's signature, the live line,
 * the settled duration, or a summary of the work it folded away.
 */
export function deriveFoldTitle({
  habit,
  standaloneReply,
  workingTitle,
  startedAt,
  waitingForApproval,
  managed,
  pendingQuestion,
  t,
  background,
  agentName,
  agentMascot,
  turnModelName,
  durationMs,
  inlineWork,
  summarizedWork,
}: FoldTitleInput): TranscriptFoldTitle {
  if (habit || standaloneReply) {
    return { kind: "agent", name: agentName ?? habit?.name };
  }
  if (workingTitle) {
    return {
      kind: "live",
      startedAt,
      paused: waitingForApproval,
      waitingLabel:
        managed && waitingForApproval
          ? t("transcript.waiting_orchestrator")
          : pendingQuestion
            ? t("transcript.waiting_answers")
            : undefined,
      background,
      modelName: turnModelName,
    };
  }
  if (agentMascot && agentName) {
    // A Mono signs its settled turns with just its mascot and name.
    return { kind: "signed", name: agentName };
  }
  if (durationMs != null) {
    return { kind: "duration", durationMs, modelName: turnModelName };
  }
  if (inlineWork && turnModelName) {
    return { kind: "inline", name: turnModelName };
  }
  return {
    kind: "summary",
    text: workSummaryLine(summarizedWork, false, t),
  };
}

export function isCurrentTurnItem(
  item: TurnItem,
  searchCurrent: string | null,
): boolean {
  return item.type === "block"
    ? item.block.id === searchCurrent
    : item.blocks.some((block) => block.id === searchCurrent);
}

export function isCompactFollowUpItem(
  item: TurnItem,
  index: number,
  items: TurnItem[],
  inlineWork: boolean,
  stacksIntoNextTurn: boolean,
): boolean {
  const next = items[index + 1];
  return (
    inlineWork &&
    item.type === "block" &&
    item.block.role === "user" &&
    (next
      ? next.type === "block" && next.block.role === "user"
      : stacksIntoNextTurn)
  );
}
