import {
  asRecord,
  detailFromToolPart,
  KNOWN_HIDDEN_AGENTS,
  openCodeChildSessionId,
  previewFromToolPart,
  stringField,
  toolKindFromName,
  type OpenCodePart,
} from "./opencodeProtocol";
import {
  openCodeV2TextPart,
  TEXT_EVENT_TYPES,
  TOOL_EVENT_TYPES,
} from "./opencodeV2Events";
import {
  buildToolPart,
  messageInfoFromStep,
  parsePart,
  roleForPart,
} from "./opencodeParts";
import type { Live } from "./opencodeLive";
import {
  agentToolTitle,
  codeToolCallFromCode,
  composeToolTitle,
  extractShellCommand,
  extractToolSkillName,
} from "../../core/preview";

/**
 * A synchronous ancestry walk over the session map recorded from
 * `session.created` events. The HTTP lookup used elsewhere is async; event
 * routing needs a synchronous gate so unrelated sessions on the same server
 * never bank parts or message ids.
 */
function isTrackedChildSession(live: Live, sessionId: string): boolean {
  let ancestor: string | undefined = sessionId;
  const visited = new Set<string>();
  while (ancestor && !visited.has(ancestor)) {
    if (
      ancestor === live.openCodeSessionId ||
      live.subagentSessions.has(ancestor)
    )
      return true;
    visited.add(ancestor);
    ancestor = live.sessionParentById.get(ancestor);
  }
  return false;
}

/** Child-session text, tool and step events feed the parent's agent row. */
export function handleSubagentV2(
  live: Live,
  sessionId: string,
  type: string,
  properties: Record<string, unknown>,
): void {
  if (!isTrackedChildSession(live, sessionId)) return;
  if (type === "session.snapshot") {
    const messages = Array.isArray(properties.messages)
      ? properties.messages
      : [];
    for (const value of messages) {
      const message = asRecord(value);
      const info = message ? asRecord(message.info) : null;
      if (!message || !info) continue;
      const id = stringField(info, "id");
      const role = stringField(info, "role");
      const agent = stringField(info, "agent");
      const hidden = agent != null && KNOWN_HIDDEN_AGENTS.has(agent);
      if (id && (role === "user" || role === "assistant")) {
        live.messageRoleById.set(id, hidden ? "hidden" : role);
      }
      for (const value of Array.isArray(message.parts) ? message.parts : []) {
        const part = parsePart(value);
        if (!part) continue;
        live.partById.set(part.id, part);
        mirrorSubagentPart(live, sessionId, part);
      }
    }
    return;
  }
  if (type.startsWith("session.step.")) {
    const info = messageInfoFromStep(live, type, properties);
    if (!info) return;
    const id = stringField(info, "id");
    const role = stringField(info, "role");
    const agent = stringField(info, "agent");
    const model = stringField(info, "modelID");
    if (
      role === "assistant" &&
      model &&
      !(agent && KNOWN_HIDDEN_AGENTS.has(agent)) &&
      live.sessionParentById.get(sessionId) === live.openCodeSessionId
    ) {
      live.subagentModels.set(sessionId, model);
      const callId = live.subagentSessions.get(sessionId);
      if (callId)
        live.onEvent({
          type: "tool.updated",
          callId,
          kind: "agent",
          agentModel: model,
        });
    }
    if (id && (role === "user" || role === "assistant")) {
      live.messageRoleById.set(
        id,
        agent && KNOWN_HIDDEN_AGENTS.has(agent) ? "hidden" : role,
      );
      for (const part of live.partById.values()) {
        if (part.messageID === id) mirrorSubagentPart(live, sessionId, part);
      }
    }
    return;
  }
  let part: OpenCodePart | null = null;
  if (TEXT_EVENT_TYPES.has(type)) {
    const delta = type.endsWith(".delta");
    const text = delta
      ? typeof properties.delta === "string"
        ? properties.delta
        : ""
      : type.endsWith(".ended")
        ? typeof properties.text === "string"
          ? properties.text
          : undefined
        : "";
    if (text === undefined) return;
    const next = openCodeV2TextPart(type, properties, text);
    if (!next) return;
    // Deltas arrive as fragments. The child's step row is one line that the
    // user reads while it streams, so it needs the accumulated text; storing
    // the fragment alone made the row swap to every new piece.
    part = delta
      ? { ...next, text: (live.partById.get(next.id)?.text ?? "") + text }
      : next;
  } else if (TOOL_EVENT_TYPES.has(type)) {
    part = buildToolPart(live, type, properties);
  }
  if (!part) return;
  live.partById.set(part.id, part);
  mirrorSubagentPart(live, sessionId, part);
}

/** How many parts an unidentified child may bank before its row is known. */
const MAX_PENDING_SUBAGENT = 64;

/**
 * Task metadata names the child session. Arrival order is not an identity:
 * concurrent tasks can create their sessions in any order.
 */
export function trackSubagentRow(
  live: Live,
  callId: string,
  part: OpenCodePart,
): void {
  const named = openCodeChildSessionId(part);
  if (named && named !== live.openCodeSessionId) {
    bindSubagentSession(live, named, callId);
  }
}

function bindSubagentSession(
  live: Live,
  sessionId: string,
  callId: string,
): void {
  if (live.subagentSessions.get(sessionId) === callId) return;
  live.subagentSessions.set(sessionId, callId);
  const model = live.subagentModels.get(sessionId);
  if (model)
    live.onEvent({
      type: "tool.updated",
      callId,
      kind: "agent",
      agentModel: model,
    });
  const backlog = live.pendingSubagent.get(sessionId);
  live.pendingSubagent.delete(sessionId);
  for (const part of backlog ?? [])
    emitSubagentStep(live, callId, sessionId, part);
}

/**
 * One thing a subagent did, mirrored onto its row. Until the child's session
 * is tied to a row the part is kept, because a task's opening moves arrive
 * before OpenCode reports the session it created for them.
 */
function mirrorSubagentPart(
  live: Live,
  sessionId: string,
  part: OpenCodePart,
): void {
  const callId = live.subagentSessions.get(sessionId);
  if (callId) {
    emitSubagentStep(live, callId, sessionId, part);
    return;
  }
  if (part.type !== "tool" && part.type !== "text" && part.type !== "reasoning")
    return;
  const backlog = live.pendingSubagent.get(sessionId) ?? [];
  const index = backlog.findIndex((entry) => entry.id === part.id);
  if (index >= 0) backlog[index] = part;
  else backlog.push(part);
  if (backlog.length > MAX_PENDING_SUBAGENT) backlog.shift();
  if (!live.pendingSubagent.has(sessionId) && live.pendingSubagent.size >= 32) {
    const oldest = live.pendingSubagent.keys().next().value;
    if (oldest !== undefined) live.pendingSubagent.delete(oldest);
  }
  live.pendingSubagent.set(sessionId, backlog);
}

function emitSubagentStep(
  live: Live,
  callId: string,
  sessionId: string,
  part: OpenCodePart,
): void {
  if (part.messageID && !live.messageRoleById.has(part.messageID)) return;
  if (roleForPart(live, part) !== "assistant") return;
  if (part.type === "text" || part.type === "reasoning") {
    const text = part.text?.trim();
    if (!text) return;
    live.onEvent({
      type: "agent.step",
      callId,
      stepId: `${sessionId}:${part.id}`,
      kind: part.type === "reasoning" ? "reasoning" : "message",
      text,
    });
    return;
  }
  if (part.type !== "tool") return;
  const tool = part.tool ?? "tool";
  const state = part.state ?? {};
  const status = typeof state.status === "string" ? state.status : "pending";
  const codeCall =
    tool === "execute"
      ? codeToolCallFromCode(asRecord(state.input)?.code)
      : undefined;
  const kind = codeCall?.kind ?? toolKindFromName(tool);
  const preview = previewFromToolPart(part);
  // Subagent calls carry no state.title; the description lives on the input.
  const input = asRecord(state.input);
  const agentTitle =
    kind === "agent" && input ? agentToolTitle(input, tool) : undefined;
  const composed = codeCall
    ? codeCall.title
    : composeToolTitle({
        kind,
        title: (typeof state.title === "string" && state.title) || tool,
        command: extractShellCommand(state.input),
        skill: extractToolSkillName(tool, state.input),
        path: preview?.path,
        query: preview?.query,
        previewKind: preview?.kind,
      });
  const title =
    agentTitle ??
    (composed ||
      (typeof state.title === "string" && state.title) ||
      tool);
  const failed = status === "error";
  live.onEvent({
    type: "agent.step",
    callId,
    stepId: `${sessionId}:${part.callID ?? part.id}`,
    kind: "tool",
    text: title,
    toolKind: kind,
    status: failed
      ? "failed"
      : status === "completed"
        ? "completed"
        : "in_progress",
    // Only a failure earns detail; a preview's output is never shown here.
    ...(failed ? { detail: detailFromToolPart(part) } : {}),
    ...(preview ? { preview } : {}),
  });
  if (kind === "agent") trackSubagentRow(live, callId, part);
}
