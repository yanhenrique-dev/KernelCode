import {
  appendOpenCodeAssistantTextDelta,
  asRecord,
  KNOWN_HIDDEN_AGENTS,
  mergeOpenCodeAssistantText,
  stringField,
  textDeltaEvent,
  type OpenCodePart,
} from "./opencodeProtocol";
import {
  openCodeV2ContentText,
  openCodeV2TextPart,
} from "./opencodeV2Events";
import { emitContext } from "./opencodeContext";
import type { Live } from "./opencodeLive";

/** Build the assistant message info a v2 step describes. */
export function messageInfoFromStep(
  live: Live,
  type: string,
  properties: Record<string, unknown>,
): Record<string, unknown> | null {
  const sessionID = stringField(properties, "sessionID");
  const messageID = stringField(properties, "assistantMessageID");
  if (!sessionID || !messageID) return null;
  if (type === "session.step.started") {
    const model = asRecord(properties.model);
    const info = {
      id: messageID,
      sessionID,
      role: "assistant",
      agent: stringField(properties, "agent"),
      providerID: stringField(model, "providerID"),
      modelID: stringField(model, "id"),
    };
    live.messageInfoById.set(messageID, info);
    return info;
  }
  const base = live.messageInfoById.get(messageID) ?? {
    id: messageID,
    sessionID,
    role: "assistant",
  };
  const info: Record<string, unknown> = { ...base };
  if (properties.tokens !== undefined) info.tokens = properties.tokens;
  if (properties.cost !== undefined) info.cost = properties.cost;
  if (properties.error !== undefined) info.error = properties.error;
  if (type === "session.step.ended" || type === "session.step.failed") {
    live.messageInfoById.delete(messageID);
  }
  return info;
}

export function applyStep(
  live: Live,
  type: string,
  properties: Record<string, unknown>,
): void {
  const info = messageInfoFromStep(live, type, properties);
  if (!info) return;
  const id = stringField(info, "id");
  const agent = stringField(info, "agent");
  const hidden = agent != null && KNOWN_HIDDEN_AGENTS.has(agent);
  if (id) {
    live.messageRoleById.set(id, hidden ? "hidden" : "assistant");
  }
  // A compaction assistant's usage describes the summarization call, not
  // the rebuilt context. Keep the previous meter value until a real turn
  // reports the post-compaction window level.
  if (!hidden) emitContext(live, info);
}

export function applyTextEvent(
  live: Live,
  type: string,
  properties: Record<string, unknown>,
): void {
  const delta = type.endsWith(".delta");
  const ended = type.endsWith(".ended");
  const text = delta
    ? typeof properties.delta === "string"
      ? properties.delta
      : ""
    : ended
      ? typeof properties.text === "string"
        ? properties.text
        : undefined
      : "";
  if (delta && (!text || text.length === 0)) return;
  if (ended && text === undefined) return;
  const part = openCodeV2TextPart(type, properties, text ?? "");
  if (!part) return;
  const existing = live.partById.get(part.id);
  if (delta && existing) {
    const previous = live.emittedTextByPartId.get(part.id) ?? existing.text ?? "";
    const { nextText, deltaToEmit } = appendOpenCodeAssistantTextDelta(
      previous,
      text ?? "",
    );
    live.emittedTextByPartId.set(part.id, nextText);
    live.partById.set(part.id, { ...existing, text: nextText });
    const mapped = textDeltaEvent(existing, deltaToEmit);
    if (mapped) live.onEvent(mapped);
    return;
  }
  live.partById.set(part.id, part);
  if (roleForPart(live, part) === "assistant") emitAssistantText(live, part);
}

/** Build a provider tool part from a native v2 tool event. */
export function buildToolPart(
  live: Live,
  type: string,
  properties: Record<string, unknown>,
): OpenCodePart | null {
  const sessionID = stringField(properties, "sessionID");
  // `id` is the observed key; `callID` is defensive for builds that adopt
  // the v1 transcript spelling.
  const callID = stringField(properties, "id") ?? stringField(properties, "callID");
  if (!sessionID || !callID) return null;
  const existing = live.partById.get(callID);
  const existingState = existing?.state ?? {};
  const messageID =
    stringField(properties, "assistantMessageID") ?? existing?.messageID;
  const tool =
    stringField(properties, "name") ?? existing?.tool ?? "tool";
  const input =
    properties.input ?? existingState.input ?? {};
  const metadata = properties.metadata ?? existingState.metadata;
  let state: Record<string, unknown>;
  if (type === "session.tool.input.started") {
    state = { status: "pending", input: input ?? {} };
  } else if (type === "session.tool.called" || type === "session.tool.progress") {
    state = { status: "running", input: input ?? {}, metadata };
  } else if (type === "session.tool.success") {
    state = {
      status: "completed",
      input: input ?? {},
      output: openCodeV2ContentText(properties.content),
      metadata,
    };
  } else {
    state = {
      status: "error",
      input: input ?? {},
      output: openCodeV2ContentText(properties.content),
      metadata,
      error: properties.error,
    };
  }
  return {
    id: callID,
    messageID,
    type: "tool",
    callID,
    tool,
    state,
  };
}

export function parsePart(value: unknown): OpenCodePart | null {
  const rec = asRecord(value);
  const id = stringField(rec, "id");
  const type = stringField(rec, "type");
  if (!rec || !id || !type) return null;
  const rawTime = asRecord(rec.time);
  const start = rawTime?.start;
  const end = rawTime?.end;
  const time = rawTime
    ? {
        ...(typeof start === "number" && Number.isFinite(start)
          ? { start }
          : {}),
        ...(typeof end === "number" && Number.isFinite(end) ? { end } : {}),
      }
    : undefined;
  return {
    id,
    type,
    messageID: stringField(rec, "messageID"),
    callID: stringField(rec, "callID"),
    tool: stringField(rec, "tool"),
    text: typeof rec.text === "string" ? rec.text : undefined,
    time,
    state: asRecord(rec.state) ?? undefined,
  };
}

export function roleForPart(
  live: Live,
  part: Pick<OpenCodePart, "messageID" | "type">,
): "assistant" | "user" | "hidden" | undefined {
  if (part.messageID) {
    const known = live.messageRoleById.get(part.messageID);
    if (known) return known;
  }
  return part.type === "tool" ||
    part.type === "text" ||
    part.type === "reasoning"
    ? "assistant"
    : undefined;
}

export function emitAssistantText(live: Live, part: OpenCodePart): void {
  const text = part.text;
  if (text === undefined) return;
  const previous = live.emittedTextByPartId.get(part.id);
  const { latestText, deltaToEmit } = mergeOpenCodeAssistantText(
    previous,
    text,
  );
  live.emittedTextByPartId.set(part.id, latestText);
  const mapped = textDeltaEvent(part, deltaToEmit);
  if (mapped) live.onEvent(mapped);
}
