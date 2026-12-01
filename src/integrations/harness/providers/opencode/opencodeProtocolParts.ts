import type {
  ToolPreview,
  TurnMetrics,
} from "../../../../features/sessions/model/session";
import { isTaskListToolName } from "../../../../features/sessions/model/taskList";
import { extractToolPreview } from "../../core/preview";
import {
  asRecord,
  stringField,
  type OpenCodeContextBreakdown,
  type OpenCodePart,
} from "./opencodeProtocolCore";

const NATIVE_TOOL_KINDS: Record<string, string> = {
  shell: "shell",
  bash: "shell",
  execute: "shell",
  command: "shell",
  run: "shell",
  run_command: "shell",
  execute_command: "shell",
  shell_command: "shell",
  edit: "edit",
  multiedit: "edit",
  patch: "edit",
  apply_patch: "edit",
  write: "edit",
  edit_file: "edit",
  write_file: "edit",
  read: "read",
  read_file: "read",
  readfile: "read",
  grep: "search",
  glob: "search",
  search: "search",
  find: "search",
  grep_search: "search",
  file_search: "search",
  web_search: "search",
  skill: "skill",
  skills: "skill",
  agent: "agent",
  task: "agent",
  subagent: "agent",
};

/**
 * Read a string lookup table by an untrusted key. A plain object also answers
 * to `Object.prototype` keys (`__proto__`, `constructor`), which would return a
 * non-string where callers expect a label or a tool kind.
 */
function lookupString(
  table: Readonly<Record<string, string>>,
  key: string,
): string | undefined {
  return Object.prototype.hasOwnProperty.call(table, key)
    ? table[key]
    : undefined;
}

export function toolKindFromName(
  toolName: string,
  options: { mcp?: boolean } = {},
): string {
  const normalized = toolName.toLowerCase();
  if (isTaskListToolName(toolName)) return "tasks";
  const native = lookupString(NATIVE_TOOL_KINDS, normalized);
  if (native) return native;
  // OpenCode namespaces MCP tools as `<server>_<tool>`. Matching substrings
  // would turn `shell_execute` into the native shell row and lose the server.
  // Permissions such as `external_directory` are not tools and opt out.
  if (options.mcp !== false && normalized.includes("_")) return "mcp";
  return toolName;
}

export function previewFromToolPart(
  part: OpenCodePart,
): ToolPreview | undefined {
  const tool = part.tool ?? "tool";
  const state = part.state ?? {};
  const kind = toolKindFromName(tool);
  return extractToolPreview(
    {
      title: typeof state.title === "string" ? state.title : tool,
      name: tool,
      kind,
      input: state.input,
      rawInput: state.input,
      content: state.output ?? state.metadata,
    },
    {
      title: tool,
      name: tool,
      kind,
      rawInput: state.input,
    },
  );
}

export function detailFromToolPart(part: OpenCodePart): string | undefined {
  const state = part.state ?? {};
  const status = typeof state.status === "string" ? state.status : "";
  if (status === "completed" && typeof state.output === "string")
    return state.output;
  if (status === "error") {
    if (typeof state.error === "string") return state.error;
    const error = asRecord(state.error);
    const data = asRecord(error?.data);
    return (
      stringField(data, "message") ??
      stringField(error, "message") ??
      stringField(asRecord(error?.error), "message")
    );
  }
  if (status === "running" && typeof state.title === "string")
    return state.title;
  return undefined;
}

/**
 * Provider counters are untrusted: a non-finite or negative value is not a
 * usable token count. Fold both into 0 so the sums below cannot turn negative
 * or NaN and leak into the context bar and turn metrics.
 */
function finiteNumber(
  rec: Record<string, unknown> | null,
  key: string,
): number {
  const value = rec?.[key];
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : 0;
}

/** Prompt, cache and generation split of the last request, when reported. */
export function contextBreakdownFromMessageInfo(
  info: Record<string, unknown> | null,
): OpenCodeContextBreakdown | undefined {
  const tokens = asRecord(info?.tokens);
  if (!tokens) return undefined;
  const cache = asRecord(tokens.cache);
  const cacheWrite = finiteNumber(cache, "write");
  const reasoning = finiteNumber(tokens, "reasoning");
  const prompt =
    finiteNumber(tokens, "input") + finiteNumber(cache, "read") + cacheWrite;
  const generated = finiteNumber(tokens, "output") + reasoning;
  if (prompt === 0 && generated === 0) return undefined;
  return {
    prompt,
    cached: finiteNumber(cache, "read") + cacheWrite,
    generated,
    cacheWrite,
    reasoning,
  };
}

/**
 * Extra token counters for the context popover. A provider that omits or
 * reports zero for one of them leaves that key out instead of showing an
 * all-zero row.
 */
export function contextExtrasFromMessageInfo(
  info: Record<string, unknown> | null,
): { cacheWrite?: number; reasoning?: number } | undefined {
  const tokens = asRecord(info?.tokens);
  if (!tokens) return undefined;
  const cache = asRecord(tokens.cache);
  const cacheWrite = finiteNumber(cache, "write");
  const reasoning = finiteNumber(tokens, "reasoning");
  if (cacheWrite <= 0 && reasoning <= 0) return undefined;
  return {
    ...(cacheWrite > 0 ? { cacheWrite } : {}),
    ...(reasoning > 0 ? { reasoning } : {}),
  };
}

/** Prompt tokens the provider measured for an assistant message. */
export function promptTokensFromMessageInfo(
  info: Record<string, unknown> | null,
): number | undefined {
  const prompt = contextBreakdownFromMessageInfo(info)?.prompt;
  return prompt !== undefined && prompt > 0 ? prompt : undefined;
}

export function contextUsedFromMessageInfo(
  info: Record<string, unknown> | null,
): number | undefined {
  const breakdown = contextBreakdownFromMessageInfo(info);
  if (!breakdown || breakdown.prompt === 0) return undefined;
  return breakdown.prompt + breakdown.generated;
}

export function turnMetricsFromMessageInfo(
  info: Record<string, unknown> | null,
): TurnMetrics | undefined {
  const tokens = asRecord(info?.tokens);
  if (!tokens) return undefined;
  const cache = asRecord(tokens.cache);
  const inputTokens = finiteNumber(tokens, "input");
  const outputTokens =
    finiteNumber(tokens, "output") + finiteNumber(tokens, "reasoning");
  const cacheReadTokens = finiteNumber(cache, "read");
  const cacheWriteTokens = finiteNumber(cache, "write");
  const cacheReported = cache !== null;
  const cacheableInput = inputTokens + cacheReadTokens + cacheWriteTokens;
  if (!inputTokens && !outputTokens && !cacheableInput) return undefined;
  return {
    ...(inputTokens ? { inputTokens } : {}),
    ...(outputTokens ? { outputTokens } : {}),
    ...(cacheReadTokens ? { cacheReadTokens } : {}),
    ...(cacheWriteTokens ? { cacheWriteTokens } : {}),
    ...(cacheReported && cacheableInput
      ? { cacheHitPercent: (cacheReadTokens / cacheableInput) * 100 }
      : {}),
  };
}

/**
 * The session a `task` tool spawned, when OpenCode names it on the call. A
 * subagent runs as its own session, so this is what ties the child's stream
 * back to the row that started it.
 */
export function openCodeChildSessionId(part: OpenCodePart): string | undefined {
  const state = part.state ?? {};
  const metadata = asRecord(state.metadata);
  const input = asRecord(state.input);
  for (const source of [metadata, state, input]) {
    const id =
      stringField(source, "sessionID") ??
      stringField(source, "sessionId") ??
      stringField(source, "session_id") ??
      stringField(source, "childSessionID") ??
      stringField(source, "subSessionID");
    if (id) return id;
  }
  return undefined;
}
