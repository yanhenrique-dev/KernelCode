import type {
  Attachment,
  RuntimeMode,
  ToolPreview,
  TurnMetrics,
} from "../../../../features/sessions/model/session";
import {
  attachmentPath,
  attachmentPathText,
  isVisionImage,
  promptText,
} from "../../../../features/sessions/model/attachments";
import { isTaskListToolName } from "../../../../features/sessions/model/taskList";
import { extractToolPreview } from "../../core/preview";
import { titleCaseSlug } from "../../core/providerNames";
import type { HarnessEvent } from "../../core/types";
import { loadLocale, t as translate } from "../../../../shared/lib/locale";

const tr = (
  key: Parameters<typeof translate>[1],
  vars?: Record<string, string | number>,
) => translate(loadLocale(), key, vars);

export const MINIMUM_OPENCODE_VERSION = "2.1.0";
/** Newest release the protocol in this build was written against. */
/**
 * 2.4.2 is the current checked line. Captured 2.4.2 fixtures cover a live
 * session and turn, permission/shell/question interactions, the paginated
 * message route, the model/agent catalog and the MCP status shapes. Earlier
 * fixtures still exercise the historical event variants.
 */
export const LAST_TESTED_OPENCODE_VERSION = "2.4.2";
export const KNOWN_HIDDEN_AGENTS = new Set(["compaction", "summary", "title"]);

export type ParsedOpenCodeModelSlug = {
  providerID: string;
  modelID: string;
};

export type OpenCodePermissionRule = {
  permission: string;
  pattern: string;
  action: "allow" | "deny" | "ask";
};

export type OpenCodeV2PermissionRule = {
  action: string;
  resource: string;
  effect: "allow" | "deny" | "ask";
};

export type OpenCodePart = {
  id: string;
  type: string;
  messageID?: string;
  callID?: string;
  tool?: string;
  text?: string;
  time?: { start?: number; end?: number };
  state?: Record<string, unknown>;
};

export function asRecord(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

export function stringField(
  rec: Record<string, unknown> | null | undefined,
  key: string,
): string | undefined {
  if (!rec) return undefined;
  const value = rec[key];
  return typeof value === "string" && value.trim() ? value : undefined;
}

export function parseOpenCodeModelSlug(
  slug: string | null | undefined,
): ParsedOpenCodeModelSlug | null {
  if (typeof slug !== "string") return null;
  const trimmed = slug.trim();
  const separator = trimmed.indexOf("/");
  if (separator <= 0 || separator === trimmed.length - 1) return null;
  return {
    providerID: trimmed.slice(0, separator),
    modelID: trimmed.slice(separator + 1),
  };
}

/**
 * The provider and model that produced a message. 2.3.2 typed messages carry
 * them under `model`; 2.1.4 stored them at the top level. Reading both keeps
 * the context window available after a restart on either wire shape.
 */
export function messageModelIdentity(
  info: Record<string, unknown> | null | undefined,
): { providerID?: string; modelID?: string } {
  const model = asRecord(info?.model);
  return {
    providerID:
      stringField(info, "providerID") ?? stringField(model, "providerID"),
    modelID:
      stringField(info, "modelID") ??
      stringField(model, "id") ??
      stringField(model, "modelID"),
  };
}

/**
 * Translate a server-side model/agent selection into the KernelCode session
 * fields. The event is also emitted for KernelCode's own request; applying it
 * again is idempotent, and it is the only way to follow a change another
 * OpenCode client made.
 */
export function openCodeSelectionConfig(
  type: string,
  properties: Record<string, unknown>,
): { model?: string; modelSettings?: Record<string, string> } | null {
  if (type === "session.model.selected") {
    const model = asRecord(properties.model);
    const providerID = stringField(model, "providerID");
    const modelID = stringField(model, "id") ?? stringField(model, "modelID");
    if (!providerID || !modelID) return null;
    const variant = stringField(model, "variant");
    return {
      model: `opencode:${providerID}/${modelID}`,
      ...(variant ? { modelSettings: { variant } } : {}),
    };
  }
  if (type === "session.agent.selected") {
    const agent = stringField(properties, "agent");
    return agent ? { modelSettings: { agent } } : null;
  }
  return null;
}

const SEMVER_PATTERN =
  /(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?/;

export function parseOpenCodeVersion(output: string): string | null {
  const match = output.match(SEMVER_PATTERN);
  if (!match) return null;
  const [, major, minor, patch, prerelease] = match;
  return `${major}.${minor}.${patch}${prerelease ? `-${prerelease}` : ""}`;
}

export type SemverParts = {
  numbers: [number, number, number];
  prerelease: string[];
};

/**
 * Semver split for precedence. Build metadata is parsed and dropped, as
 * semver.org §10 requires it to carry no ordering.
 */
export function parseSemver(value: string): SemverParts | null {
  const match = value.trim().match(SEMVER_PATTERN);
  if (!match) return null;
  const [, major, minor, patch, prerelease] = match;
  return {
    numbers: [
      Number.parseInt(major, 10),
      Number.parseInt(minor, 10),
      Number.parseInt(patch, 10),
    ],
    prerelease: prerelease ? prerelease.split(".") : [],
  };
}

/**
 * Semver precedence. A prerelease sorts below its release (`2.1.0-next.5 <
 * 2.1.0`), numeric identifiers compare numerically, and a numeric identifier
 * sorts below an alphanumeric one.
 */
export function compareSemver(left: string, right: string): number {
  const a = parseSemver(left);
  const b = parseSemver(right);
  if (!a || !b) return 0;
  for (let i = 0; i < 3; i += 1) {
    const delta = a.numbers[i] - b.numbers[i];
    if (delta !== 0) return delta;
  }
  if (a.prerelease.length === 0 && b.prerelease.length === 0) return 0;
  if (a.prerelease.length === 0) return 1;
  if (b.prerelease.length === 0) return -1;
  const shared = Math.min(a.prerelease.length, b.prerelease.length);
  for (let i = 0; i < shared; i += 1) {
    const delta = compareIdentifier(a.prerelease[i], b.prerelease[i]);
    if (delta !== 0) return delta;
  }
  return a.prerelease.length - b.prerelease.length;
}

function compareIdentifier(left: string, right: string): number {
  const leftNumeric = /^\d+$/.test(left);
  const rightNumeric = /^\d+$/.test(right);
  if (leftNumeric && rightNumeric) {
    return Number.parseInt(left, 10) - Number.parseInt(right, 10);
  }
  if (leftNumeric) return -1;
  if (rightNumeric) return 1;
  return left < right ? -1 : left > right ? 1 : 0;
}

/**
 * True when the release is newer than the newest one this build was written
 * against. Callers warn; they do not block, because a minor bump should not
 * take a working install offline.
 */
export function isNewerThanTestedOpenCode(version: string | null): boolean {
  if (!version) return false;
  return compareSemver(version, LAST_TESTED_OPENCODE_VERSION) > 0;
}

/** Why a version cannot be used, so callers can classify without parsing text. */
export type OpenCodeVersionErrorReason = "unreadable" | "too-old";

export class OpenCodeVersionError extends Error {
  readonly reason: OpenCodeVersionErrorReason;

  constructor(reason: OpenCodeVersionErrorReason, message: string) {
    super(message);
    this.name = "OpenCodeVersionError";
    this.reason = reason;
  }
}

export function assertSupportedOpenCodeVersion(version: string | null): void {
  const parsed = version ? parseSemver(version) : null;
  if (!version || !parsed) {
    throw new OpenCodeVersionError(
      "unreadable",
      tr("harness.opencode.version_unreadable", {
        minimum: MINIMUM_OPENCODE_VERSION,
      }),
    );
  }
  if (compareSemver(version, MINIMUM_OPENCODE_VERSION) < 0) {
    throw new OpenCodeVersionError(
      "too-old",
      tr("harness.opencode.version_too_old", {
        version,
        minimum: MINIMUM_OPENCODE_VERSION,
      }),
    );
  }
}

export function sameDirectory(left: string, right: string): boolean {
  const normalize = (value: string) =>
    value.replace(/\\/g, "/").replace(/\/+$/, "");
  return normalize(left) === normalize(right);
}

/** Inserts into an insertion-ordered map, dropping the oldest entry past `limit`. */
export function rememberBounded<K, V>(
  map: Map<K, V>,
  key: K,
  value: V,
  limit: number,
): void {
  map.set(key, value);
  dropOldest(map, limit);
}

export function rememberBoundedSet<K>(
  set: Set<K>,
  key: K,
  limit: number,
): void {
  set.add(key);
  dropOldest(set, limit);
}

function dropOldest<K>(
  collection: Map<K, unknown> | Set<K>,
  limit: number,
): void {
  if (collection.size <= limit) return;
  const oldest = collection.keys().next();
  if (!oldest.done) collection.delete(oldest.value);
}

export function isOpenCodeNotFound(cause: unknown): boolean {
  const seen = new Set<object>();
  const queue: unknown[] = [cause];
  for (let steps = 0; queue.length > 0 && steps < 32; steps += 1) {
    const node = queue.shift();
    if (node === null || typeof node !== "object" || seen.has(node)) continue;
    seen.add(node);
    const record = node as Record<string, unknown>;
    const response = record.response;
    const statuses = [
      record.status,
      record.statusCode,
      response !== null && typeof response === "object"
        ? (response as { status?: unknown }).status
        : undefined,
    ].filter((status): status is number => typeof status === "number");
    if (statuses.includes(404)) return true;
    if (statuses.length > 0) continue;
    const name = record.name;
    if (typeof name === "string" && name.toLowerCase() === "notfounderror") {
      return true;
    }
    for (const key of ["cause", "body", "error", "data"] as const) {
      if (record[key] !== undefined) queue.push(record[key]);
    }
  }
  return false;
}

export function buildOpenCodePermissionRules(
  runtimeMode: RuntimeMode,
): OpenCodePermissionRule[] {
  if (runtimeMode === "full-access") {
    return [{ permission: "*", pattern: "*", action: "allow" }];
  }
  // Supervised asks for every tool except questions, the same prompt the
  // approval UI already renders for commands and edits.
  return [
    { permission: "*", pattern: "*", action: "ask" },
    { permission: "question", pattern: "*", action: "allow" },
  ];
}

export function toOpenCodeV2PermissionRules(
  rules: OpenCodePermissionRule[],
): OpenCodeV2PermissionRule[] {
  return rules.map((rule) => ({
    action: rule.permission,
    resource: rule.pattern,
    effect: rule.action,
  }));
}

export function toOpenCodePermissionReply(
  decision: "allow" | "always" | "deny",
): "once" | "always" | "reject" {
  if (decision === "always") return "always";
  return decision === "allow" ? "once" : "reject";
}

export function toFileUrl(path: string): string {
  const normalized = path.replace(/\\/g, "/");
  const abs = normalized.startsWith("/") ? normalized : `/${normalized}`;
  return `file://${abs.split("/").map(encodeURIComponent).join("/")}`;
}

export type OpenCodePromptPart =
  | { type: "text"; text: string }
  | { type: "file"; mime: string; filename: string; url: string };

/**
 * OpenCode forwards native file parts to the selected model provider. Keep
 * those parts to formats its provider adapters consistently support; local
 * files of every other type remain available to the agent through their path.
 */
export function toOpenCodePromptParts(
  text: string,
  attachments: Attachment[] | undefined,
): OpenCodePromptPart[] {
  const body = promptText(text, attachments ?? []);
  const textParts = body ? [body] : [];
  const parts: Array<{
    type: "file";
    mime: string;
    filename: string;
    url: string;
  }> = [];
  for (const attachment of attachments ?? []) {
    const mime = attachment.mimeType.trim().toLowerCase();
    if (!mime.startsWith("text/") && !isVisionImage(mime)) {
      textParts.push(attachmentPathText(attachment));
      continue;
    }
    const url =
      !attachment.path && attachment.data
        ? `data:${attachment.mimeType};base64,${attachment.data}`
        : toFileUrl(attachmentPath(attachment));
    parts.push({
      type: "file",
      mime: attachment.mimeType,
      filename: attachment.name,
      url,
    });
  }
  return [
    ...(textParts.length > 0
      ? [{ type: "text" as const, text: textParts.join("\n\n") }]
      : []),
    ...parts,
  ];
}

export function mergeOpenCodeAssistantText(
  previousText: string | undefined,
  nextText: string,
): { latestText: string; deltaToEmit: string } {
  const latestText =
    previousText &&
    previousText.length > nextText.length &&
    previousText.startsWith(nextText)
      ? previousText
      : nextText;
  return {
    latestText,
    deltaToEmit: latestText.slice(
      commonPrefixLength(previousText ?? "", latestText),
    ),
  };
}

export function appendOpenCodeAssistantTextDelta(
  previousText: string,
  delta: string,
): { nextText: string; deltaToEmit: string } {
  return { nextText: previousText + delta, deltaToEmit: delta };
}

function commonPrefixLength(left: string, right: string): number {
  let index = 0;
  while (
    index < left.length &&
    index < right.length &&
    left[index] === right[index]
  ) {
    index += 1;
  }
  return index;
}

export { titleCaseSlug };

export function inferDefaultVariant(
  providerID: string,
  variants: string[],
): string | undefined {
  if (variants.length === 1) return variants[0];
  if (providerID === "anthropic" || providerID.startsWith("google")) {
    return variants.includes("high") ? "high" : undefined;
  }
  // Variants are reasoning levels on every provider (e.g. minimal/low/medium
  // /high/xhigh), so prefer medium, then high, regardless of provider.
  if (variants.includes("medium")) return "medium";
  if (variants.includes("high")) return "high";
  return undefined;
}

const VARIANT_LABELS: Record<string, string> = {
  none: "None",
  thinking: "Thinking",
  minimal: tr("model.variant.minimal"),
  low: "Low",
  medium: tr("model.variant.medium"),
  high: "High",
  xhigh: tr("model.variant.xhigh"),
  "extra-high": tr("model.variant.xhigh"),
  max: "Max",
  ultra: "Ultra",
};

const VARIANT_ORDER = [
  "none",
  "thinking",
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh",
  "extra-high",
  "max",
  "ultra",
];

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

/** Human label for an OpenCode variant value. */
export function openCodeVariantLabel(value: string): string {
  return (
    lookupString(VARIANT_LABELS, value) ??
    lookupString(VARIANT_LABELS, value.toLowerCase()) ??
    titleCaseSlug(value)
  );
}

/** Sort variant values from lowest to highest effort; unknown values sort last. */
export function sortOpenCodeVariants(values: string[]): string[] {
  const rank = (value: string): number => {
    const index = VARIANT_ORDER.indexOf(value.toLowerCase());
    return index < 0 ? Number.MAX_SAFE_INTEGER : index;
  };
  return [...values].sort((left, right) => {
    const delta = rank(left) - rank(right);
    return delta !== 0 ? delta : left.localeCompare(right);
  });
}

export function inferDefaultAgent(
  agents: Array<{ name: string }>,
): string | undefined {
  return (
    agents.find((agent) => agent.name === "build")?.name ?? agents[0]?.name
  );
}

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

export function permissionTitle(
  permission: string,
  patterns: string[],
): string {
  const detail = patterns.length > 0 ? patterns.join("\n") : permission;
  switch (permission) {
    case "bash":
      return detail ? `Run ${detail}` : "Run command";
    case "edit":
      return detail ? `Edit ${detail}` : "Edit file";
    case "read":
      return detail ? `Read ${detail}` : "Read file";
    default:
      return detail || permission;
  }
}

export function sessionErrorMessage(error: unknown): string {
  if (!error || typeof error !== "object") return "OpenCode session failed.";
  const rec = error as Record<string, unknown>;
  const data = asRecord(rec.data);
  const message =
    stringField(data, "message") ??
    stringField(rec, "message") ??
    stringField(asRecord(rec.error), "message");
  return message ?? "OpenCode session failed.";
}

export type OpenCodeSessionErrorKind =
  | "aborted"
  | "provider-unavailable"
  | "model-unavailable"
  | "other";

/**
 * Classifies a v2 terminal error. `provider.internal` is only a provider
 * outage when the upstream status says so; a 500 can still be a request the
 * server rejected, so it keeps the raw message.
 */
export function openCodeSessionErrorKind(
  error: unknown,
): OpenCodeSessionErrorKind {
  const rec = asRecord(error);
  const type = stringField(rec, "type");
  if (type === "aborted") return "aborted";
  if (type === "provider.no-route") return "model-unavailable";
  const rawStatus = rec?.status;
  const status =
    typeof rawStatus === "number"
      ? rawStatus
      : typeof rawStatus === "string"
        ? Number.parseInt(rawStatus, 10)
        : Number.NaN;
  if (
    type === "provider.internal" &&
    (status === 502 || status === 503 || status === 504)
  ) {
    return "provider-unavailable";
  }
  return "other";
}

/**
 * Text for a v2 terminal error. An aborted run is the user's own stop, so it
 * returns undefined and the caller closes the turn without an error block.
 */
export function openCodeSessionErrorNotice(
  error: unknown,
): string | undefined {
  switch (openCodeSessionErrorKind(error)) {
    case "aborted":
      return undefined;
    case "provider-unavailable":
      return tr("session.error.provider_unavailable");
    case "model-unavailable":
      return tr("session.error.provider_no_route");
    default:
      return sessionErrorMessage(error);
  }
}

/**
 * Context level from an OpenCode assistant message `info`.
 *
 * Cached reads still occupy the window, so they count alongside fresh input;
 * output counts because it carries into the next request.
 */
/** Prompt tokens the provider measured for an assistant message. */
export type OpenCodeContextBreakdown = {
  prompt: number;
  cached: number;
  generated: number;
  /** Fresh cache writes, kept separately for the context popover. */
  cacheWrite: number;
  /** Reasoning tokens, kept separately for the context popover. */
  reasoning: number;
};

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

export function eventSessionId(
  event: Record<string, unknown>,
): string | undefined {
  const properties = asRecord(event.properties);
  if (!properties) return undefined;
  const sessionID = stringField(properties, "sessionID");
  if (sessionID) return sessionID;
  const form = asRecord(properties.form);
  const request = asRecord(properties.request);
  const info = asRecord(properties.info);
  return (
    stringField(form, "sessionID") ??
    stringField(request, "sessionID") ??
    stringField(info, "sessionID") ??
    (typeof event.type === "string" && event.type.startsWith("session.")
      ? stringField(info, "id")
      : undefined)
  );
}


export function textDeltaEvent(
  part: OpenCodePart,
  text: string,
): HarnessEvent | null {
  if (!text) return null;
  if (part.type === "reasoning") return { type: "reasoning.delta", text };
  return { type: "message.delta", text };
}
