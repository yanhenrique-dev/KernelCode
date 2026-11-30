import type { Translate } from "../../../shared/lib/locale";
import {
  artifactCards,
  type ArtifactCard,
} from "../../artifacts/data/artifacts";
import { monoSpawnedSessions } from "../../monos/model/monoSpawnedSessions";
import type { MessageDelivery } from "../../monos/model/monoMessaging";
import type { MonoLook } from "../../monos/model/mono";
import { deliverablesOf, type DeliverableFile } from "./deliverables";
import { harnessForTurn } from "./secondOpinion";
import type { Block, HarnessId } from "./session";
import {
  activityStillRunning,
  firstFoldableIndex,
  foldableWork,
  foldedBlocks,
  initialThinkingIndex,
  isProseBlock,
  joinedTurnStart,
  lastActivityIndex,
  monoTurnLatestStart,
  monoTurnRuns,
  needsApproval,
  opensNewStretch,
  turnCopyText,
  workSummaryLine,
  type TurnItem,
  type WorkFold,
} from "./transcriptActivity";
import type { TranscriptTurnCache } from "./transcriptTurnCache";
import {
  launchAnchors,
  monoTurnUserBlock,
  stacksAfterReaction,
  sumDurations,
  turnDuration,
  turnUserBlock,
} from "./transcriptTurns";

/** The props a turn's derivation reads from its host surface. */
export type TranscriptTurnPropsInput = {
  busy?: boolean;
  messageDeliveries?: ReadonlyMap<string, MessageDelivery>;
  agentName?: string;
  agentMascot?: Pick<MonoLook, "mascot" | "color">;
  inlineWork?: boolean;
  managed?: boolean;
  daySeparators?: boolean;
  backgroundTasks?: string[];
  pendingQuestion?: boolean;
  harness?: HarnessId;
};

/** Parent-owned state the derivation reads for one turn. */
export type TranscriptTurnViewInput = {
  props: TranscriptTurnPropsInput;
  t: Translate;
  turns: Block[][];
  blocks: Block[];
  activeTurnIndex: number;
  turnCache: TranscriptTurnCache;
  undeliveredMessageIds: ReadonlySet<string>;
  openWork: Record<string, boolean>;
  visible: boolean;
  preparingHandoff: boolean;
  currentModelName?: string;
  waitingForApproval: boolean;
  searchCurrent: string | null;
};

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

export type TranscriptTurnModel = {
  isLastTurn: boolean;
  inlineWork: boolean;
  pendingQuestion: boolean;
  runs: Block[][];
  userBlock?: Block;
  standaloneReply: boolean;
  durationMs?: number;
  interrupted: boolean;
  settled: boolean;
  proposals: Block[];
  artifacts: ArtifactCard[];
  deliverables: DeliverableFile[];
  items: TurnItem[];
  foldedAt: number;
  initialThinkingAt: number;
  startedAt?: number;
  stampAt?: number;
  answering: boolean;
  workStillRunning: boolean;
  workAnimating: boolean;
  turnModel?: Block["turnModel"];
  turnHarness?: HarnessId;
  turnId: string;
  launchCards: ReturnType<typeof launchAnchors>;
  fold?: WorkFold;
  foldWork: TranscriptFoldEntry[];
  foldSubagents: TranscriptFoldEntry[];
  summarizedWork: Block[];
  workOpen: boolean;
  live: boolean;
  background: string[];
  turnModelName?: string;
  foldTitle: TranscriptFoldTitle;
  reactedOnly: boolean;
  copyText: string;
  showFoldLine: boolean;
  firstWork: number;
  foldLineAt: number;
  stacksIntoNextTurn: boolean;
  stackedOnPreviousTurn: boolean;
  completedAt?: number;
  durationLabel?: string;
  monoHeaderSearchCurrent: boolean;
  searchCurrent: string | null;
};

export type TranscriptTurnDerivation = {
  turn: Block[];
  absoluteIndex: number;
  view: TranscriptTurnViewInput;
};

/**
 * Everything one turn decides before it renders: which blocks became items,
 * where the work folds, and which line speaks for the turn. Pure so the same
 * inputs always produce the same view, with no hooks or React elements.
 */
export function deriveTranscriptTurn({
  turn,
  absoluteIndex,
  view,
}: TranscriptTurnDerivation): TranscriptTurnModel {
  const {
    t,
    turns,
    blocks,
    activeTurnIndex,
    turnCache,
    undeliveredMessageIds,
    openWork,
    visible,
    preparingHandoff,
    currentModelName,
    waitingForApproval,
    searchCurrent,
  } = view;
  const {
    busy,
    messageDeliveries,
    agentName,
    agentMascot,
    inlineWork = false,
    managed = false,
    daySeparators = false,
    backgroundTasks,
    pendingQuestion = false,
    harness,
  } = view.props;

  const isLastTurn = absoluteIndex === turns.length - 1;
  // A Mono's own follow-up replies join the turn they follow; each run keeps
  // its prompt, but the turn reads as one message.
  const runs = inlineWork ? monoTurnRuns(turn) : [turn];
  const userBlock = inlineWork
    ? monoTurnUserBlock(runs[0], messageDeliveries)
    : turnUserBlock(turn, managed);
  const lastRun =
    runs.length > 1
      ? monoTurnUserBlock(runs[runs.length - 1], messageDeliveries)
      : userBlock;
  const habit = turn[0].monoHabit;
  // Older saved reports may have lost their habit tag. A Mono's standalone
  // reply still needs its identity and response actions.
  const standaloneReply =
    !userBlock && !!(agentName || habit) && turn.some(isProseBlock);
  const durationMs =
    runs.length > 1
      ? sumDurations(
          runs.map(
            (run) => monoTurnUserBlock(run, messageDeliveries)?.durationMs,
          ),
        )
      : (userBlock?.durationMs ?? turnDuration(turn));
  // The interrupt block stays in the data for resume; only its presentation
  // moves beside the duration below.
  const interrupted = turn.some((block) => block.notice === "interrupt");
  const settled = !(
    busy &&
    !standaloneReply &&
    absoluteIndex === activeTurnIndex
  );
  const proposals = turn.filter((block) => block.orchestration);
  const artifacts = artifactCards(turn);
  const deliverables = deliverablesOf(turn);
  // Proposals are turn results, like the changes card. Keep them out of the
  // live work and append them after all of the lead's output.
  const items = turnCache.turnItems(turn, settled, {
    managed,
    inlineWork,
    undeliveredMessageIds,
  });
  // Earlier activity groups have already been followed by prose or more work.
  // Only the last one can still be the live group.
  const foldedAt = lastActivityIndex(items);
  const initialThinkingAt = initialThinkingIndex(items);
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
  // The agent starting its answer is the end of the work: fold the groups
  // then, not when the turn finally settles, so the collapse never lands
  // under the text you have already started reading.
  const answering =
    foldedAt >= 0 &&
    items
      .slice(foldedAt + 1)
      .some((item) => item.type === "block" && isProseBlock(item.block));
  const workStillRunning = activityStillRunning(turn);
  // New turns carry immutable model provenance. Legacy turns do not, so omit
  // their model instead of rewriting history from the picker.
  const turnModel = userBlock?.turnModel;
  const turnHarness = harness
    ? (turnModel?.harness ?? harnessForTurn(blocks, turn, harness))
    : undefined;
  // Work the turn has already answered for folds away behind one line,
  // leaving the prompt and the answer to it.
  const turnId = turn[0].id;
  const spawnedSessions = inlineWork ? monoSpawnedSessions(turn) : [];
  const launchCards = launchAnchors(items, spawnedSessions);
  const fold = inlineWork ? undefined : foldableWork(items);
  const folded = fold ? foldedBlocks(items, fold) : [];
  const summarizedWork = inlineWork
    ? items.flatMap((item) => (item.type === "block" ? [] : item.blocks))
    : folded;
  // A turn id is provider data: `__proto__` must not borrow a value from
  // Object.prototype and open a fold that was never toggled.
  const workOpen = Object.hasOwn(openWork, turnId) ? openWork[turnId] : false;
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
  // A Mono's turns are its own, whichever model ran them.
  const turnModelName =
    agentName ?? turnModel?.name ?? (live ? currentModelName : undefined);
  // The fold line speaks for the main agent only. A delegated run has its own
  // row, which says who is working and how it went, so saying it again here
  // would be two lines telling the same story.
  let foldTitle: TranscriptFoldTitle;
  if (habit || standaloneReply) {
    foldTitle = { kind: "agent", name: agentName ?? habit?.name };
  } else if (workingTitle) {
    foldTitle = {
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
  } else if (agentMascot && agentName) {
    // A Mono signs its settled turns with just its mascot and name.
    foldTitle = { kind: "signed", name: agentName };
  } else if (durationMs != null) {
    foldTitle = { kind: "duration", durationMs, modelName: turnModelName };
  } else if (inlineWork && turnModelName) {
    foldTitle = { kind: "inline", name: turnModelName };
  } else {
    foldTitle = {
      kind: "summary",
      text: workSummaryLine(summarizedWork, false, t),
    };
  }
  // A Mono that only reacted answered on the message itself.
  const reactedOnly =
    inlineWork &&
    !live &&
    items.every(
      (item) => item.type === "block" && item.block.role === "user",
    ) &&
    items.some((item) => item.type === "block" && !!item.block.monoReaction);
  // The row belongs to the answer: a turn restored without timing still keeps
  // copy and save. Live turns do not need the text yet.
  const copyText = settled
    ? turnCopyText(
        inlineWork
          ? items.flatMap((item) => (item.type === "block" ? [item.block] : []))
          : turn,
      )
    : "";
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
  const completedAt =
    habit?.at ??
    (runs.length > 1 && lastRun?.startedAt != null
      ? lastRun.startedAt + (lastRun.durationMs ?? 0)
      : startedAt != null
        ? startedAt + (durationMs ?? 0)
        : undefined);
  const durationLabel = standaloneReply
    ? (agentName ?? habit?.name)
    : undefined;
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
    isLastTurn,
    inlineWork,
    pendingQuestion,
    runs,
    userBlock,
    standaloneReply,
    durationMs,
    interrupted,
    settled,
    proposals,
    artifacts,
    deliverables,
    items,
    foldedAt,
    initialThinkingAt,
    startedAt,
    stampAt,
    answering,
    workStillRunning,
    workAnimating: !waitingForApproval && !pendingQuestion,
    turnModel,
    turnHarness,
    turnId,
    launchCards,
    fold,
    foldWork,
    foldSubagents,
    summarizedWork,
    workOpen,
    live,
    background,
    turnModelName,
    foldTitle,
    reactedOnly,
    copyText,
    showFoldLine,
    firstWork,
    foldLineAt,
    stacksIntoNextTurn,
    stackedOnPreviousTurn,
    completedAt,
    durationLabel,
    monoHeaderSearchCurrent,
    searchCurrent,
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
