import {
  artifactCards,
  type ArtifactCard,
} from "../../artifacts/data/artifacts";
import { monoSpawnedSessions } from "../../monos/model/monoSpawnedSessions";
import { deliverablesOf, type DeliverableFile } from "./deliverables";
import type { Block } from "./session";
import { turnCopyText, type TurnItem } from "./transcriptActivity";
import { launchAnchors } from "./transcriptTurns";

/** The turn facts its result cards read. */
export type TurnCardsInput = {
  turn: Block[];
  items: TurnItem[];
  settled: boolean;
  inlineWork: boolean;
};

export type TurnCards = {
  proposals: Block[];
  artifacts: ArtifactCard[];
  deliverables: DeliverableFile[];
  launchCards: ReturnType<typeof launchAnchors>;
  copyText: string;
};

/**
 * The turn's results: proposed changes, artifacts, pinned files, launches and
 * the text its copy action reproduces. Proposals are turn results, like the
 * changes card, so they stay out of the live work.
 */
export function deriveTurnCards({
  turn,
  items,
  settled,
  inlineWork,
}: TurnCardsInput): TurnCards {
  const proposals = turn.filter((block) => block.orchestration);
  const artifacts = artifactCards(turn);
  const deliverables = deliverablesOf(turn);
  const launched = inlineWork ? monoSpawnedSessions(turn) : [];
  const launchCards = launchAnchors(items, launched);
  // The row belongs to the answer: a turn restored without timing still keeps
  // copy and save. Live turns do not need the text yet.
  const copyText = settled
    ? turnCopyText(
        inlineWork
          ? items.flatMap((item) => (item.type === "block" ? [item.block] : []))
          : turn,
      )
    : "";

  return { proposals, artifacts, deliverables, launchCards, copyText };
}
