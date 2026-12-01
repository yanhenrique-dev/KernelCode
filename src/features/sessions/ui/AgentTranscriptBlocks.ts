import { useLayoutEffect, useMemo, useRef } from "react";

import {
  isHarnessAuthError,
  supportsHarnessLogin,
} from "../../../integrations/harness/core/authSupport";
import { monoReactionBlocks } from "../../monos/model/monoReaction";
import { lastUserTurnBlock } from "../model/editLastTurn";
import type { Block, HarnessId } from "../model/session";
import { userTurnCount } from "../model/transcriptTurns";

/**
 * A Mono's reaction sits on the message it answers, not in a bubble. Auth
 * errors from a harness that can sign in are shown by the connection banner
 * instead of as a failed turn.
 */
export function visibleTranscriptBlocks(
  sourceBlocks: Block[],
  isMonoChat: boolean,
  harness?: HarnessId,
) {
  const chatBlocks = isMonoChat
    ? monoReactionBlocks(sourceBlocks)
    : sourceBlocks;
  if (!harness || !supportsHarnessLogin(harness)) return chatBlocks;
  const visibleBlocks = chatBlocks.filter(
    (block) =>
      !(
        block.role === "system" &&
        block.notice === "error" &&
        isHarnessAuthError(block.text)
      ),
  );
  return visibleBlocks.length === chatBlocks.length
    ? chatBlocks
    : visibleBlocks;
}

export type UserTurnCounter = {
  firstId?: string;
  length: number;
  managed: boolean;
  count: number;
};

/**
 * Recounts users only when the transcript is replaced or a page is prepended;
 * a streaming append counts just the new tail.
 */
export function nextUserTurnCounter(
  current: UserTurnCounter | null,
  blocks: Block[],
  managed: boolean,
): UserTurnCounter {
  if (
    !current ||
    current.firstId !== blocks[0]?.id ||
    current.managed !== managed ||
    blocks.length < current.length
  ) {
    return {
      firstId: blocks[0]?.id,
      length: blocks.length,
      managed,
      count: userTurnCount(blocks, managed),
    };
  }
  if (blocks.length === current.length) return current;

  let count = current.count;
  for (let index = current.length; index < blocks.length; index += 1) {
    const block = blocks[index];
    if (block.role === "user" && (managed || !block.internal)) count += 1;
  }
  return {
    firstId: current.firstId,
    length: blocks.length,
    managed,
    count,
  };
}

export function useAgentTranscriptBlocks({
  sourceBlocks,
  harness,
  isMonoChat,
}: {
  sourceBlocks: Block[];
  harness?: HarnessId;
  isMonoChat: boolean;
}) {
  const blocks = useMemo(
    () => visibleTranscriptBlocks(sourceBlocks, isMonoChat, harness),
    [harness, isMonoChat, sourceBlocks],
  );
  const editableUserBlockId = useMemo(
    () => lastUserTurnBlock(blocks)?.id,
    [blocks],
  );
  const seenBlocks = useRef<Set<string> | null>(null);
  const seenFirstId = useRef<string | undefined>(undefined);
  const seenCount = useRef(0);
  if (!seenBlocks.current) {
    seenBlocks.current = new Set(
      blocks.filter((block) => block.text).map((block) => block.id),
    );
    seenFirstId.current = blocks[0]?.id;
    seenCount.current = blocks.length;
  }
  useLayoutEffect(() => {
    // A stream only appends blocks and replaces the live tail, so inspect the
    // tail instead of the whole history on every ~30 Hz flush. A prepended
    // page changes the first block: that rare case still scans the page after
    // paint. The render-time set stays untouched: `revealOnMount` reads it
    // before this effect runs.
    const seen = seenBlocks.current!;
    const prepended = seenFirstId.current !== blocks[0]?.id;
    const start = prepended ? 0 : Math.max(0, seenCount.current - 1);
    for (let index = start; index < blocks.length; index += 1) {
      if (blocks[index].text) seen.add(blocks[index].id);
    }
    seenFirstId.current = blocks[0]?.id;
    seenCount.current = blocks.length;
  }, [blocks]);

  return { blocks, editableUserBlockId, seenBlocks };
}

/** The count lives in a ref so appends do not need a second pass over history. */
export function useUserTurnCounter(blocks: Block[], managed: boolean) {
  const userTurns = useRef<UserTurnCounter | null>(null);
  userTurns.current = nextUserTurnCounter(userTurns.current, blocks, managed);
  return userTurns.current;
}
