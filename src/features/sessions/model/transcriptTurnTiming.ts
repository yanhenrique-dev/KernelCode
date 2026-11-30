import type { MessageDelivery } from "../../monos/model/monoMessaging";
import type { Block } from "./session";
import {
  activityStillRunning,
  initialThinkingIndex,
  isProseBlock,
  joinedTurnStart,
  lastActivityIndex,
  monoTurnLatestStart,
  opensNewStretch,
  type TurnItem,
} from "./transcriptActivity";
import {
  monoTurnUserBlock,
  sumDurations,
  turnDuration,
  turnUserBlock,
} from "./transcriptTurns";

/** The turn facts that establish when it ran and whether it is over. */
export type TurnClockInput = {
  turn: Block[];
  runs: Block[][];
  userBlock?: Block;
  lastRun?: Block;
  habit?: Block["monoHabit"];
  standaloneReply: boolean;
  turns: Block[][];
  absoluteIndex: number;
  activeTurnIndex: number;
  busy?: boolean;
  managed: boolean;
  inlineWork: boolean;
  daySeparators: boolean;
  messageDeliveries?: ReadonlyMap<string, MessageDelivery>;
};

export type TurnClock = {
  durationMs?: number;
  settled: boolean;
  startedAt?: number;
  stampAt?: number;
  completedAt?: number;
};

/**
 * The clock a turn shows: how long it took, when it started, whether the live
 * turn has settled, and where a day separator belongs.
 */
export function deriveTurnClock({
  turn,
  runs,
  userBlock,
  lastRun,
  habit,
  standaloneReply,
  turns,
  absoluteIndex,
  activeTurnIndex,
  busy,
  managed,
  inlineWork,
  daySeparators,
  messageDeliveries,
}: TurnClockInput): TurnClock {
  const durationMs =
    runs.length > 1
      ? sumDurations(
          runs.map(
            (run) => monoTurnUserBlock(run, messageDeliveries)?.durationMs,
          ),
        )
      : (userBlock?.durationMs ?? turnDuration(turn));
  const settled = !(
    busy &&
    !standaloneReply &&
    absoluteIndex === activeTurnIndex
  );
  const startedAt =
    userBlock?.startedAt ??
    habit?.at ??
    turn[0].startedAt ??
    joinedTurnStart(turns, absoluteIndex);
  const previousTurn = turns[absoluteIndex - 1];
  const previousAt = !previousTurn
    ? undefined
    : inlineWork
      ? monoTurnLatestStart(previousTurn)
      : (turnUserBlock(previousTurn, managed)?.startedAt ??
        previousTurn[0].monoHabit?.at ??
        previousTurn[0].startedAt);
  const stampAt =
    daySeparators && startedAt != null && opensNewStretch(startedAt, previousAt)
      ? startedAt
      : undefined;
  const completedAt =
    habit?.at ??
    (runs.length > 1 && lastRun?.startedAt != null
      ? lastRun.startedAt + (lastRun.durationMs ?? 0)
      : startedAt != null
        ? startedAt + (durationMs ?? 0)
        : undefined);

  return { durationMs, settled, startedAt, stampAt, completedAt };
}

/** The turn facts that place its work and its live status line. */
export type WorkTimingInput = {
  turn: Block[];
  items: TurnItem[];
  turns: Block[][];
  absoluteIndex: number;
  visible: boolean;
  preparingHandoff: boolean;
  settled: boolean;
  backgroundTasks?: string[];
};

export type WorkTiming = {
  foldedAt: number;
  initialThinkingAt: number;
  answering: boolean;
  workStillRunning: boolean;
  live: boolean;
  background: string[];
  workingTitle: boolean;
};

/**
 * Where the turn's work groups sit and whether the turn still owns the live
 * line: the clock, the running work, and the background commands it left.
 */
export function deriveWorkTiming({
  turn,
  items,
  turns,
  absoluteIndex,
  visible,
  preparingHandoff,
  settled,
  backgroundTasks,
}: WorkTimingInput): WorkTiming {
  // Earlier activity groups have already been followed by prose or more work.
  // Only the last one can still be the live group.
  const foldedAt = lastActivityIndex(items);
  const initialThinkingAt = initialThinkingIndex(items);
  // The agent starting its answer is the end of the work: fold the groups
  // then, not when the turn finally settles, so the collapse never lands
  // under the text you have already started reading.
  const answering =
    foldedAt >= 0 &&
    items
      .slice(foldedAt + 1)
      .some((item) => item.type === "block" && isProseBlock(item.block));
  const workStillRunning = activityStillRunning(turn);
  // The fold line is the turn's status line from the first token to the last:
  // the mark, and the clock beside it. It never moves, so a turn settling does
  // not shuffle the layout around the answer.
  const live = visible && !settled && !preparingHandoff;
  // Yielding with a command still running is not the end of the turn: keep
  // the live line (and its clock) while the background work runs. The session
  // carries the commands, not the turn that left them, so only the last turn
  // may claim them — earlier turns keep their finished summary instead of all
  // showing the same background line.
  const background =
    absoluteIndex === turns.length - 1 ? (backgroundTasks ?? []) : [];
  const workingTitle =
    live || (visible && !preparingHandoff && background.length > 0);

  return {
    foldedAt,
    initialThinkingAt,
    answering,
    workStillRunning,
    live,
    background,
    workingTitle,
  };
}
