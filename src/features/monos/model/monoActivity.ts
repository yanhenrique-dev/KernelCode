import type { Block, Session } from "../../sessions/model/session";
import { groupMonoChatTurns } from "../../sessions/model/transcriptActivity";

export type MonoActivitySelection = {
  sessionId: string;
  turnId: string;
  /** Retain an archived turn after the viewer returns to the live window. */
  blocks: Block[];
};

type ResolvedMonoActivity = {
  turnId: string;
  blocks: Block[];
  live: boolean;
};

export function resolveMonoActivity(
  selection: MonoActivitySelection | null,
  session: Pick<Session, "id" | "blocks" | "busy"> | undefined,
): ResolvedMonoActivity | null {
  if (!selection || selection.sessionId !== session?.id) return null;
  const turns = groupMonoChatTurns(session.blocks);
  const current = turns.find((turn) => turn[0]?.id === selection.turnId);
  return {
    turnId: selection.turnId,
    blocks: current ?? selection.blocks,
    live: !!session.busy && !!current && current === turns[turns.length - 1],
  };
}
