import type { Translate } from "../../../shared/lib/locale";
import type { ArtifactCard } from "../../artifacts/data/artifacts";
import type { MessageDelivery } from "../../monos/model/monoMessaging";
import type { MonoLook } from "../../monos/model/mono";
import type { DeliverableFile } from "./deliverables";
import { harnessForTurn } from "./secondOpinion";
import type { Block, HarnessId } from "./session";
import {
  isProseBlock,
  monoTurnRuns,
  type TurnItem,
  type WorkFold,
} from "./transcriptActivity";
import type { TranscriptTurnCache } from "./transcriptTurnCache";
import { deriveTurnCards, type TurnCards } from "./transcriptTurnCards";
import {
  deriveFoldTitle,
  deriveTurnFold,
  type TranscriptFoldEntry,
  type TranscriptFoldTitle,
} from "./transcriptTurnFold";
import { deriveTurnClock, deriveWorkTiming } from "./transcriptTurnTiming";
import { monoTurnUserBlock, turnUserBlock } from "./transcriptTurns";

export type { TranscriptFoldEntry, TranscriptFoldTitle };
export { isCompactFollowUpItem, isCurrentTurnItem } from "./transcriptTurnFold";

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
  launchCards: TurnCards["launchCards"];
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

  const clock = deriveTurnClock({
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
  });
  const items = turnCache.turnItems(turn, clock.settled, {
    managed,
    inlineWork,
    undeliveredMessageIds,
  });
  const timing = deriveWorkTiming({
    turn,
    items,
    turns,
    absoluteIndex,
    visible,
    preparingHandoff,
    settled: clock.settled,
    backgroundTasks,
  });
  const fold = deriveTurnFold({
    turn,
    items,
    turns,
    absoluteIndex,
    inlineWork,
    daySeparators,
    habit,
    standaloneReply,
    live: timing.live,
    durationMs: clock.durationMs,
    openWork,
    searchCurrent,
  });
  const cards = deriveTurnCards({
    turn,
    items,
    settled: clock.settled,
    inlineWork,
  });
  // The interrupt block stays in the data for resume; only its presentation
  // moves beside the duration.
  const interrupted = turn.some((block) => block.notice === "interrupt");
  // New turns carry immutable model provenance. Legacy turns do not, so omit
  // their model instead of rewriting history from the picker.
  const turnModel = userBlock?.turnModel;
  const turnHarness = harness
    ? (turnModel?.harness ?? harnessForTurn(blocks, turn, harness))
    : undefined;
  const turnId = turn[0].id;
  // A Mono's turns are its own, whichever model ran them.
  const turnModelName =
    agentName ?? turnModel?.name ?? (timing.live ? currentModelName : undefined);
  // The fold line speaks for the main agent only. A delegated run has its own
  // row, which says who is working and how it went, so saying it again here
  // would be two lines telling the same story.
  const foldTitle = deriveFoldTitle({
    habit,
    standaloneReply,
    workingTitle: timing.workingTitle,
    startedAt: clock.startedAt,
    waitingForApproval,
    managed,
    pendingQuestion,
    t,
    background: timing.background,
    agentName,
    agentMascot,
    turnModelName,
    durationMs: clock.durationMs,
    inlineWork,
    summarizedWork: fold.summarizedWork,
  });
  const durationLabel = standaloneReply
    ? (agentName ?? habit?.name)
    : undefined;

  return {
    isLastTurn,
    inlineWork,
    pendingQuestion,
    runs,
    userBlock,
    standaloneReply,
    durationMs: clock.durationMs,
    interrupted,
    settled: clock.settled,
    proposals: cards.proposals,
    artifacts: cards.artifacts,
    deliverables: cards.deliverables,
    items,
    foldedAt: timing.foldedAt,
    initialThinkingAt: timing.initialThinkingAt,
    startedAt: clock.startedAt,
    stampAt: clock.stampAt,
    answering: timing.answering,
    workStillRunning: timing.workStillRunning,
    workAnimating: !waitingForApproval && !pendingQuestion,
    turnModel,
    turnHarness,
    turnId,
    launchCards: cards.launchCards,
    fold: fold.fold,
    foldWork: fold.foldWork,
    foldSubagents: fold.foldSubagents,
    summarizedWork: fold.summarizedWork,
    workOpen: fold.workOpen,
    live: timing.live,
    background: timing.background,
    turnModelName,
    foldTitle,
    reactedOnly: fold.reactedOnly,
    copyText: cards.copyText,
    showFoldLine: fold.showFoldLine,
    firstWork: fold.firstWork,
    foldLineAt: fold.foldLineAt,
    stacksIntoNextTurn: fold.stacksIntoNextTurn,
    stackedOnPreviousTurn: fold.stackedOnPreviousTurn,
    completedAt: clock.completedAt,
    durationLabel,
    monoHeaderSearchCurrent: fold.monoHeaderSearchCurrent,
    searchCurrent,
  };
}
