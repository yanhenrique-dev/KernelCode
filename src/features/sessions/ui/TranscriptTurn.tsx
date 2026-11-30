import { memo, type RefObject } from "react";

import type { useLocale } from "../../../shared/lib/locale";
import type { useTranscriptLayout } from "../hooks/useTranscriptLayout";
import type { Block } from "../model/session";
import type { TranscriptTurnCache } from "../model/transcriptTurnCache";
import { deriveTranscriptTurn } from "../model/transcriptTurnView";
import type { AgentTranscriptProps } from "./AgentTranscriptProps";
import { DaySeparator } from "./TranscriptChrome";
import { HistoryTurn } from "./HistoryTurn";
import { TranscriptTurnFooter } from "./TranscriptTurnFooter";
import { TranscriptTurnItems } from "./TranscriptTurnItems";

/** Parent-owned state the turn view reads while rendering one turn. */
export type TranscriptTurnView = {
  props: AgentTranscriptProps;
  t: ReturnType<typeof useLocale>["t"];
  turns: Block[][];
  blocks: Block[];
  activeTurnIndex: number;
  turnCache: TranscriptTurnCache;
  undeliveredMessageIds: ReadonlySet<string>;
  openWork: Record<string, boolean>;
  toggleWork: (turnId: string, currentlyOpen: boolean) => void;
  visible: boolean;
  preparingHandoff: boolean;
  currentModelName?: string;
  waitingForApproval: boolean;
  transcriptLayout: ReturnType<typeof useTranscriptLayout>;
  isMonoChat: boolean;
  seenBlocks: RefObject<Set<string> | null>;
  wasVisible: RefObject<boolean>;
  searchCurrent: string | null;
  editableUserBlockId?: string;
  anchorTurn: boolean;
  promptAnchor: boolean;
};

type Props = {
  turn: Block[];
  absoluteIndex: number;
  view: TranscriptTurnView;
};

/** One conversation turn: prompt, work fold, blocks, launches and footer actions. */
function TranscriptTurnContent({ turn, absoluteIndex, view }: Props) {
  const model = deriveTranscriptTurn({ turn, absoluteIndex, view });

  return (
    <HistoryTurn
      key={turn[0].id}
      id={model.turnId}
      // A stacked message sits as close as one in the same turn, so the gap
      // between turns gives way.
      className={`transcript-turn flex min-w-0 flex-col${model.inlineWork && !model.reactedOnly ? " transcript-turn-mono" : ""}${model.stacksIntoNextTurn ? " -mb-1" : ""}${
        model.isLastTurn ? " transcript-turn-live" : ""
      }${
        view.promptAnchor &&
        view.anchorTurn &&
        model.isLastTurn &&
        model.userBlock
          ? " transcript-turn-anchor"
          : ""
      }`}
    >
      {model.stampAt != null ? <DaySeparator at={model.stampAt} /> : null}
      <TranscriptTurnItems
        model={model}
        turn={turn}
        absoluteIndex={absoluteIndex}
        view={view}
      />
      <TranscriptTurnFooter model={model} turn={turn} view={view} />
    </HistoryTurn>
  );
}

/** Compare the transcript-wide values a turn reads, ignoring the live blocks. */
function sameTurnProps(
  previous: AgentTranscriptProps,
  next: AgentTranscriptProps,
): boolean {
  // This runs for every mounted turn on every streaming commit, so avoid the
  // Set allocation the union used to make. Equal key counts plus an own-key
  // check compare the same union of keys a prop going from absent to present
  // (for example activeWorkTurnId) is still a real change.
  if (previous === next) return true;
  const before = Object.keys(previous) as Array<keyof AgentTranscriptProps>;
  const after = Object.keys(next) as Array<keyof AgentTranscriptProps>;
  if (before.length !== after.length) return false;
  for (const key of before) {
    if (key === "blocks") continue;
    if (!Object.hasOwn(next, key) || previous[key] !== next[key]) return false;
  }
  return true;
}

function sameTurnView(
  previous: TranscriptTurnView,
  next: TranscriptTurnView,
  turn: Block[],
  index: number,
): boolean {
  const turnId = turn[0].id;
  if (
    previous.visible !== next.visible ||
    previous.activeTurnIndex !== next.activeTurnIndex ||
    previous.openWork[turnId] !== next.openWork[turnId] ||
    previous.searchCurrent !== next.searchCurrent ||
    previous.transcriptLayout !== next.transcriptLayout ||
    previous.isMonoChat !== next.isMonoChat ||
    previous.currentModelName !== next.currentModelName ||
    previous.waitingForApproval !== next.waitingForApproval ||
    previous.preparingHandoff !== next.preparingHandoff ||
    previous.editableUserBlockId !== next.editableUserBlockId ||
    previous.anchorTurn !== next.anchorTurn ||
    previous.promptAnchor !== next.promptAnchor ||
    previous.undeliveredMessageIds !== next.undeliveredMessageIds ||
    previous.turnCache !== next.turnCache ||
    previous.toggleWork !== next.toggleWork ||
    previous.t !== next.t ||
    !sameTurnProps(previous.props, next.props)
  ) {
    return false;
  }
  // A turn's own array is stable unless its content changed. Its neighbours
  // are only compared by identity: a new turn must re-render the one before
  // it, while the live turn's streaming text must not touch older rows.
  return (
    previous.turns.length === next.turns.length &&
    previous.turns[index - 1] === next.turns[index - 1] &&
    previous.turns[index + 1] === next.turns[index + 1]
  );
}

/**
 * React re-creates every row element when the live turn streams. Without this
 * memo, every mounted historical turn re-ran its activity grouping and footer
 * work on each ~30 Hz flush; `turn` identity is the cheap signal that a turn's
 * own content changed.
 */
export const TranscriptTurn = memo(
  TranscriptTurnContent,
  (previous, next) =>
    previous.turn === next.turn &&
    previous.absoluteIndex === next.absoluteIndex &&
    sameTurnView(previous.view, next.view, next.turn, next.absoluteIndex),
);
