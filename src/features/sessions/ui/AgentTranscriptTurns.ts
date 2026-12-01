import { useMemo, useRef, useState } from "react";

import type { MessageDelivery } from "../../monos/model/monoMessaging";
import type { Block } from "../model/session";
import { TranscriptTurnCache } from "../model/transcriptTurnCache";

/**
 * The newest turn the agent is answering. A scheduled update or a sign-off
 * handoff can land while the chat's own turn is still running, so they do not
 * count as the live answer.
 */
export function findActiveTurnIndex(turns: Block[][]): number {
  for (let index = turns.length - 1; index >= 0; index -= 1) {
    const first = turns[index][0];
    if (!first.monoHabit && first.role !== "handoff") return index;
  }
  return -1;
}

/** Groups the transcript into turns and keeps the live turn's cache warm. */
export function useAgentTranscriptTurns({
  blocks,
  managed,
  inlineWork,
  messageDeliveries,
}: {
  blocks: Block[];
  managed: boolean;
  inlineWork: boolean;
  messageDeliveries?: ReadonlyMap<string, MessageDelivery>;
}) {
  const [turnCache] = useState(() => new TranscriptTurnCache());
  const undeliveredMessageIds = useMemo(
    () => new Set(messageDeliveries?.keys()),
    [messageDeliveries],
  );
  const turns = turnCache.group(blocks, managed, inlineWork);
  const turnsRef = useRef(turns);
  turnsRef.current = turns;
  return {
    turnCache,
    undeliveredMessageIds,
    turns,
    turnsRef,
    activeTurnIndex: findActiveTurnIndex(turns),
  };
}
