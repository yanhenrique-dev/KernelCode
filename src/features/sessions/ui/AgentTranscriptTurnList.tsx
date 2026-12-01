import type { RefObject } from "react";

import type { Block } from "../model/session";
import {
  TranscriptTurn,
  type TranscriptTurnView,
} from "./TranscriptTurn";
import {
  TranscriptWindow,
  type TranscriptWindowHandle,
} from "./TranscriptWindow";

export type AgentTranscriptTurnListProps = {
  /** False until the transcript has been in front at least once. */
  opened: boolean;
  virtual: boolean;
  turns: Block[][];
  firstVisibleTurn: number;
  scroller: HTMLDivElement | null;
  startMargin: number;
  prepending: boolean;
  selectedTurns: readonly number[];
  sessionId?: string;
  turnView: TranscriptTurnView;
  windowRef: RefObject<TranscriptWindowHandle | null>;
};

/** The grouped turns inside the measured or virtual window. */
export function AgentTranscriptTurnList({
  opened,
  virtual,
  turns,
  firstVisibleTurn,
  scroller,
  startMargin,
  prepending,
  selectedTurns,
  sessionId,
  turnView,
  windowRef,
}: AgentTranscriptTurnListProps) {
  if (!opened) return null;

  return (
    <TranscriptWindow
      ref={windowRef}
      virtual={virtual}
      turns={turns}
      firstIndex={firstVisibleTurn}
      scroller={scroller}
      startMargin={startMargin}
      shift={prepending}
      keepMounted={selectedTurns}
      estimatedTurnHeight={320}
      cacheKey={sessionId ?? turns[0]?.[0]?.id}
    >
      {(turn, absoluteIndex) => (
        <TranscriptTurn
          key={turn[0].id}
          turn={turn}
          absoluteIndex={absoluteIndex}
          view={turnView}
        />
      )}
    </TranscriptWindow>
  );
}
