import { taskListFromToolInput } from "../../../../features/sessions/model/taskList";
import { harnessMessage } from "../../core/messages";
import {
  agentInputType,
  agentToolTitle,
  codeToolCallFromCode,
  composeToolTitle,
  extractShellCommand,
  extractToolSkillName,
} from "../../core/preview";
import {
  asRecord,
  detailFromToolPart,
  KNOWN_HIDDEN_AGENTS,
  previewFromToolPart,
  stringField,
  toolKindFromName,
  type OpenCodePart,
} from "./opencodeProtocol";
import type { Live } from "./opencodeLive";
import { emitContext } from "./opencodeContext";
import {
  emitAssistantText,
  parsePart,
  roleForPart,
} from "./opencodeParts";
import { trackSubagentRow } from "./opencodeSubagents";
import { settledToolQuestion } from "./opencodeInteractions";

/** Apply the HTTP transcript snapshot used after a stream reconnect. */
export function applySnapshot(
  live: Live,
  properties: Record<string, unknown>,
): void {
  const messages = Array.isArray(properties.messages) ? properties.messages : [];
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
    if (role === "assistant" && !hidden) emitContext(live, info);
    for (const value of Array.isArray(message.parts) ? message.parts : []) {
      const part = parsePart(value);
      if (!part) continue;
      live.partById.set(part.id, part);
      if (roleForPart(live, part) === "assistant") emitAssistantText(live, part);
      if (part.type === "tool") emitTool(live, part);
    }
  }
}

/**
 * Tool names harnesses use for a clarifying question; a settled question call
 * keeps the questions it asked and what the user answered, for the transcript.
 */
const QUESTION_TOOL = /^(question|ask_user_question|ask_question)$/i;

export function emitTool(live: Live, part: OpenCodePart): void {
  const callId = part.callID ?? part.id;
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
  const agentType =
    kind === "agent" && input ? agentInputType(input) : undefined;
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
  const detail = detailFromToolPart(part);
  const tasks = taskListFromToolInput(tool, state.input);
  if (tasks) live.onEvent({ type: "tasks.updated", items: tasks });
  if (status === "pending") {
    live.onEvent({
      type: "tool.started",
      callId,
      title,
      kind,
      status: "pending",
      preview,
      ...(agentType ? { agentType } : {}),
    });
    if (kind === "agent") trackSubagentRow(live, callId, part);
    return;
  }
  const question = QUESTION_TOOL.test(tool)
    ? settledToolQuestion(state.input, state.output)
    : undefined;
  live.onEvent({
    type: status === "pending" ? "tool.started" : "tool.updated",
    callId,
    title,
    kind,
    status:
      status === "error"
        ? "failed"
        : status === "completed"
          ? "completed"
          : status,
    detail:
      detail ??
      (status === "error"
        ? kind === "agent"
          ? harnessMessage("harness.subagent_failed")
          : harnessMessage("harness.tool_failed")
        : undefined),
    ...(question ? { question } : {}),
    preview,
    ...(agentType ? { agentType } : {}),
  });
  // Bind after creating the parent block: replayed steps need an owner.
  if (kind === "agent") trackSubagentRow(live, callId, part);
}
