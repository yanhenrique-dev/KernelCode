import type { Block, Session } from "../../../features/sessions/model/session";
import { hasReadableText } from "../../../shared/lib/text";
import { lastMatchingBlock } from "./applyHelpers";
import { joinStreamText } from "./streamText";
import type { HarnessEvent } from "./types";

/** Status pings repeat; keep one row per run instead of stacking identical lines. */
function appendStatus(session: Session, text: string): Session {
  const trimmed = text.trim();
  if (!trimmed) return session;
  const last = [...session.blocks]
    .reverse()
    .find((block) => block.role !== "reasoning");
  if (last?.role === "system" && last.text === trimmed) return session;
  return appendBlock(session, {
    id: crypto.randomUUID(),
    role: "system",
    text: trimmed,
  });
}

function upsertKeyedStatus(
  session: Session,
  key: string,
  text: string,
): Session {
  const trimmed = text.trim();
  const turnStart = lastMatchingBlock(
    session.blocks,
    // Mono outbox bubbles and mid-turn follow-ups do not start a new turn.
    (block) =>
      block.role === "user" &&
      (block.sentAt == null || block.startedAt != null) &&
      !session.queuedMessages?.some((message) => message.blockId === block.id),
  );
  const index = lastMatchingBlock(
    session.blocks,
    (block, at) => at > turnStart && block.statusKey === key,
  );
  if (index < 0) {
    if (!trimmed) return session;
    return appendBlock(session, {
      id: crypto.randomUUID(),
      role: "system",
      text: trimmed,
      statusKey: key,
    });
  }
  if (session.blocks[index].text === trimmed) return session;
  const blocks = session.blocks.slice();
  if (trimmed) blocks[index] = { ...blocks[index], text: trimmed };
  else blocks.splice(index, 1);
  return { ...session, blocks };
}

function appendImage(
  session: Session,
  event: Extract<HarnessEvent, { type: "image.generated"; path: string }>,
): Session {
  return appendBlock(session, {
    id: crypto.randomUUID(),
    role: "image",
    text: "",
    image: {
      path: event.path,
      name: event.name,
      mimeType: event.mimeType,
      size: event.size,
      ...(event.alt ? { alt: event.alt } : {}),
    },
  });
}

function appendBlock(session: Session, block: Block): Session {
  return {
    ...session,
    blocks: [
      ...(block.role === "system" && !block.interjection
        ? session.blocks
        : sealLastStream(session.blocks)),
      block,
    ],
  };
}

/** Only ordinary status rows leave an open prose stream intact. */
function patchStreaming(
  session: Session,
  role: "assistant" | "reasoning",
  input: string | readonly string[],
  streaming: boolean,
): Session {
  if (
    role === "reasoning" &&
    (typeof input === "string" ? !input : input.every((text) => !text))
  )
    return session;
  let index = session.blocks.length - 1;
  while (
    index >= 0 &&
    session.blocks[index].role === "system" &&
    !session.blocks[index].interjection
  )
    index--;
  const last = session.blocks[index];
  // A completion closes one provider message. The next delta is a new message
  // even when no tool or status row landed between them; joining the two can
  // turn separate Markdown blocks into text such as `commitConnect`.
  if (last?.role === role && last.streaming) {
    // Fold against the existing text in order: providers can mix tokens and
    // full snapshots, so concatenating the incoming chunks would duplicate text.
    const nextText =
      typeof input === "string"
        ? joinStreamText(last.text, input)
        : input.reduce(joinStreamText, last.text);
    if (nextText === last.text && last.streaming === streaming) return session;
    const blocks = session.blocks.slice();
    blocks[index] = {
      ...last,
      text: nextText,
      streaming,
    };
    return { ...session, blocks };
  }
  const blocks = sealLastStream(session.blocks);
  blocks.push({
    id: crypto.randomUUID(),
    role,
    text: typeof input === "string" ? input : input.reduce(joinStreamText, ""),
    streaming,
  });
  return { ...session, blocks };
}

function sealLastStream(blocks: Block[]): Block[] {
  let index = blocks.length - 1;
  while (
    index >= 0 &&
    blocks[index].role === "system" &&
    !blocks[index].interjection
  )
    index--;
  const last = blocks[index];
  if (
    !last?.streaming ||
    (last.role !== "assistant" && last.role !== "reasoning")
  ) {
    return blocks.slice();
  }
  const next = blocks.slice();
  if (isBareProseStream(last)) next.splice(index, 1);
  else next[index] = { ...last, streaming: false };
  return next;
}

function isBareProseStream(block: Block): boolean {
  return (
    block.role === "assistant" &&
    !!block.streaming &&
    !hasReadableText(block.text)
  );
}

function finishRole(session: Session, role: Block["role"]): Session {
  return {
    ...session,
    blocks: session.blocks.flatMap((block) => {
      if (block.role !== role || !block.streaming) return [block];
      return isBareProseStream(block) ? [] : [{ ...block, streaming: false }];
    }),
  };
}

export {
  appendBlock,
  appendImage,
  appendStatus,
  finishRole,
  isBareProseStream,
  patchStreaming,
  upsertKeyedStatus,
};
