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

/** Why a version cannot be used, so callers can classify without parsing text. */
export type OpenCodeVersionErrorReason = "unreadable" | "too-old";

export type OpenCodeSessionErrorKind =
  | "aborted"
  | "provider-unavailable"
  | "model-unavailable"
  | "other";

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
