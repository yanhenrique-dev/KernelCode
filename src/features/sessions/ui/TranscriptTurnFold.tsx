import type { ReactNode } from "react";

import { isProseBlock, type TurnItem } from "../model/transcriptActivity";
import {
  isCurrentTurnItem,
  type TranscriptTurnModel,
} from "../model/transcriptTurnView";
import { turnItemKey } from "../model/transcriptTurns";
import { TurnRow } from "./TranscriptChrome";

export type RenderTurnItem = (item: TurnItem, index: number) => ReactNode;

/**
 * The rows a work fold opens: the agent's own trail, then the delegated runs
 * parked below it. The header row stays in the caller so both the fold and the
 * no-fold path can place it identically.
 */
export function renderTranscriptFoldDetails(
  model: TranscriptTurnModel,
  renderItem: RenderTurnItem,
): ReactNode[] {
  return [
    <TurnRow key="work-details" folded={!model.workOpen}>
      {() =>
        model.foldWork.map(({ entry, index }, offset) => (
          <div
            key={turnItemKey(entry)}
            data-transcript-search-item
            data-transcript-search-current={
              isCurrentTurnItem(entry, model.searchCurrent) || undefined
            }
            className={`flow-root pb-1 last:pb-0 pl-5 zen-fold-rail ${
              offset === model.foldWork.length - 1 ? "zen-fold-tail" : ""
            }${
              entry.type === "block" && isProseBlock(entry.block)
                ? " zen-fold-prose"
                : ""
            }`}
          >
            {renderItem(entry, index)}
          </div>
        ))
      }
    </TurnRow>,
    // Delegated runs sit under the agent's own work, not among it: they are a
    // second thing the turn is doing, and reading them as the first steps of
    // the main trail is what made them look like its work.
    ...model.foldSubagents.map(({ entry, index }) => (
      <div
        key={turnItemKey(entry)}
        data-transcript-search-item
        data-transcript-search-current={
          isCurrentTurnItem(entry, model.searchCurrent) || undefined
        }
        className="flow-root pb-1"
      >
        {renderItem(entry, index)}
      </div>
    )),
  ];
}
