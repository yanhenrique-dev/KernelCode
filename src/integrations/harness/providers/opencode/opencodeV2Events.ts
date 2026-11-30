import type { OpenCodePart } from "./opencodeProtocol";
import {
  asRecord,
  rememberBounded,
  rememberBoundedSet,
  stringField,
} from "./opencodeProtocol";

import { logDebug } from "../../../../shared/lib/log";

type Event = Record<string, unknown>;

const MAX_TRACKED = 512;
/** A server that emits ever-new event types must not grow the diagnostics map. */
const MAX_UNKNOWN_TYPES = 256;

/**
 * Known 2.x events KernelCode deliberately drops. Naming every one keeps a new
 * server event visible as unknown instead of letting it blend into the
 * catalog chatter that already crosses the wire.
 */
export const IGNORED_EVENT_TYPES = new Set([
  // Streamed refinements superseded by their started/ended counterparts.
  "session.tool.input.delta",
  "session.tool.input.ended",
  "session.compaction.delta",
  "session.step.streamed",
  // Timing marker: first-token latency is not rendered and the step's end
  // already carries the completed token/cost totals.
  "session.step.first-token",
  // Background job status; the shell.created/exited pair already drives the
  // app's shell rows.
  "experimental.job.updated",
  // A full message snapshot; the resync path uses it, streaming does not.
  "session.message.content.updated",
  // Tokens and cost arrive complete on `session.step.ended`.
  "session.usage.updated",
  "session.usage.recorded",
  // Turn start is inferred from `session.step.started`; the prompt response
  // already carries the inbox id.
  "session.execution.started",
  "session.inbox.enqueued",
  // Confirmations of changes KernelCode itself requested. Model and agent
  // selections are not ignored: another OpenCode client can change them, and
  // the provider applies the server's choice idempotently.
  "session.viewed",
  "session.forked",
  "session.revert.staged",
  "session.revert.cleared",
  "session.revert.committed",
  // Instruction hashes never reach the UI.
  "session.instructions.updated",
  // Server catalog and environment chatter; the app refreshes over HTTP.
  "agent.updated",
  "command.updated",
  "integration.updated",
  "mcp.status.changed",
  "mcp.tools.changed",
  "mcp.resources.changed",
  "model.updated",
  "models-dev.refreshed",
  "plugin.updated",
  "project.updated",
  "provider.updated",
  "reference.updated",
  "server.connected",
  "skill.updated",
  "websearch.updated",
  "location.shutdown",
  "credential.updated",
  "credential.switched",
  "config.updated",
  "artifact.updated",
  "worktree.updated",
  "worktree.resolved",
  "worktree.ready",
  "worktree.failed",
  "filesystem.changed",
  "installation.updated",
  "installation.update-available",
  "vcs.branch.updated",
  "global.disposed",
]);

/**
 * Spellings a v2 frame may use for the admitted input. Only names seen on the
 * wire are listed; camelCase variants such as `inputId` stay unrecognized
 * until a captured frame proves the server emits them.
 */
const WIRE_INPUT_ID_FIELDS = [
  "inputID",
  "assistantMessageID",
  "inboxID",
  "requestID",
  "messageID",
] as const;

/** The id a v2 frame uses for its admitted input, across observed spellings. */
export function wireInputId(data: Record<string, unknown>): string | undefined {
  for (const field of WIRE_INPUT_ID_FIELDS) {
    const id = stringField(data, field);
    if (id) return id;
  }
  return undefined;
}

const unknownEventCounts = new Map<string, number>();

/**
 * Counts events this build does not handle. Exposed for tests and for a
 * future diagnostics panel; the DEV log fires only on the first frame of each
 * type so a chatty server cannot flood the console.
 */
export function openCodeV2UnknownEventCounts(): ReadonlyMap<string, number> {
  return unknownEventCounts;
}

/** Test seam. */
export function resetOpenCodeV2UnknownEventCounts(): void {
  unknownEventCounts.clear();
}

export function recordUnknownEvent(type: string): void {
  if (!type) return;
  const count = (unknownEventCounts.get(type) ?? 0) + 1;
  rememberBounded(unknownEventCounts, type, count, MAX_UNKNOWN_TYPES);
  if (count === 1 && import.meta.env.DEV) {
    logDebug(`opencode.v2.unknown: ${type}`);
  }
}

/** The native 2.x frame after the `data`/`properties` spelling is settled. */
export type OpenCodeV2Frame = {
  type: string;
  properties: Event;
};

/**
 * Read a wire frame without turning it into a v1 event. The server may use
 * `data` or `properties`; both carry the same payload.
 */
export function parseOpenCodeV2Frame(
  raw: Record<string, unknown>,
): OpenCodeV2Frame | null {
  const type = stringField(raw, "type");
  if (!type) return null;
  return {
    type,
    properties: asRecord(raw.properties) ?? asRecord(raw.data) ?? {},
  };
}

export const TEXT_EVENT_TYPES = new Set([
  "session.text.started",
  "session.text.delta",
  "session.text.ended",
  "session.reasoning.started",
  "session.reasoning.delta",
  "session.reasoning.ended",
]);

export const TOOL_EVENT_TYPES = new Set([
  "session.tool.input.started",
  "session.tool.called",
  "session.tool.progress",
  "session.tool.success",
  "session.tool.failed",
]);

export function textPartType(type: string): "text" | "reasoning" {
  return type.startsWith("session.reasoning.") ? "reasoning" : "text";
}

/** The stable id KernelCode assigns to a v2 text or reasoning part. */
export function openCodeV2PartID(
  messageID: string,
  partType: "text" | "reasoning",
  ordinal: number,
): string {
  return `${messageID}:${partType}:${ordinal}`;
}

/** Build the provider part for a v2 text/reasoning frame. */
export function openCodeV2TextPart(
  type: string,
  properties: Event,
  text: string,
): OpenCodePart | null {
  const sessionID = stringField(properties, "sessionID");
  const messageID = stringField(properties, "assistantMessageID");
  if (!sessionID || !messageID) return null;
  const partType = textPartType(type);
  // The id must match the one the HTTP transcript normalizer builds. A
  // malformed ordinal (NaN, negative, fractional or a string) would fork the
  // part into an id no snapshot can ever settle, losing the text on replay.
  const rawOrdinal = properties.ordinal;
  const ordinal =
    typeof rawOrdinal === "number" &&
    Number.isInteger(rawOrdinal) &&
    rawOrdinal >= 0
      ? rawOrdinal
      : 0;
  return {
    id: openCodeV2PartID(messageID, partType, ordinal),
    messageID,
    type: partType,
    text,
  };
}

/** Text of a v2 tool result's content blocks. */
export function openCodeV2ContentText(content: unknown): string | undefined {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return undefined;
  const text = content
    .map((item) => {
      const rec = asRecord(item);
      return stringField(rec, "type") === "text"
        ? stringField(rec, "text")
        : undefined;
    })
    .filter((item): item is string => item !== undefined)
    .join("");
  return text || undefined;
}

export type OpenCodeV2InboxOutcome =
  { kind: "succeeded" | "interrupted" } | { kind: "failed"; error: unknown };

/** What an awaited inbox item waits for. */
export type InboxAwaitedKind = "turn" | "compaction";

/**
 * The outcome a terminal event proves for an awaited item. A compaction
 * terminal only settles a compaction: arming a turn's grace timer from it
 * consumes the execution terminal that follows and leaves the turn waiting
 * for the stall watchdog.
 */
export function inboxFallbackOutcome(
  type: string,
  properties: Record<string, unknown>,
  awaitedKind: InboxAwaitedKind,
): OpenCodeV2InboxOutcome | undefined {
  if (type === "session.compaction.ended") {
    return awaitedKind === "compaction" ? { kind: "succeeded" } : undefined;
  }
  if (type === "session.compaction.failed") {
    return awaitedKind === "compaction"
      ? { kind: "failed", error: properties.error }
      : undefined;
  }
  // Only a terminal may settle a waiter. A catch-all "succeeded" would turn
  // any stray frame routed here into a false completion; callers route a
  // broader type set than this helper should accept.
  if (type === "session.execution.failed")
    return { kind: "failed", error: properties.error };
  if (type === "session.execution.interrupted")
    return { kind: "interrupted" };
  if (
    type === "session.execution.succeeded" ||
    type === "session.idle" ||
    type === "session.status"
  )
    return { kind: "succeeded" };
  return undefined;
}

/**
 * A failed turn rejects its promise without a terminal event. Clear the
 * active-turn flag here, or the live keeps claiming a turn that is over:
 * steer would write into a dead run and the next terminal would complete the
 * wrong turn.
 */
export function clearActiveTurnIfCurrent(
  live: { activeTurn: boolean; turnDone: (() => void) | null },
  resolveTurn: (() => void) | null,
): void {
  if (live.turnDone === resolveTurn) live.activeTurn = false;
}

/**
 * OpenCode 2.x execution events carry only a session id, so a late
 * `execution.interrupted` from a stopped run looks exactly like the next
 * prompt finishing. Every prompt and compaction is admitted as an inbox item
 * whose id the server reports when the running execution picks it up
 * (`session.inbox.delivered`); an execution's terminal event settles only the
 * items delivered to it. Waiters key on their own inbox id to ignore the rest.
 */
export class OpenCodeV2InboxTracker {
  /** Bounded like `outcomes`: a service that never sends a terminal must not grow this forever. */
  private readonly delivered = new Set<string>();
  private runningCompaction: string | undefined;
  private readonly outcomes = new Map<string, OpenCodeV2InboxOutcome>();
  /** False until the server is seen reporting inbox delivery at all. */
  reportsDelivery = false;

  /** Feed a native main-session event. */
  observe(type: string, properties: Event): void {
    switch (type) {
      case "session.inbox.delivered": {
        // `inboxID` is the observed spelling; the helper keeps the tracker
        // working if a build adopts another one.
        const id = stringField(properties, "inboxID") ?? wireInputId(properties);
        if (!id) return;
        this.reportsDelivery = true;
        if (!this.delivered.has(id))
          rememberBoundedSet(this.delivered, id, MAX_TRACKED);
        return;
      }
      case "session.compaction.started":
        // Without an id, guessing among delivered items could settle a prompt
        // queued behind the compaction; the execution's end settles both.
        this.runningCompaction = wireInputId(properties);
        return;
      case "session.compaction.ended":
        if (this.runningCompaction) {
          this.settle(this.runningCompaction, { kind: "succeeded" });
        }
        this.runningCompaction = undefined;
        return;
      case "session.compaction.failed": {
        const id = wireInputId(properties) ?? this.runningCompaction;
        if (id) this.settle(id, { kind: "failed", error: properties.error });
        this.runningCompaction = undefined;
        return;
      }
    }
    const execution =
      type === "session.execution.succeeded"
        ? "succeeded"
        : type === "session.execution.interrupted"
          ? "interrupted"
          : type === "session.execution.failed"
            ? "failed"
            : undefined;
    if (!execution) return;
    const outcome: OpenCodeV2InboxOutcome =
      execution === "failed"
        ? { kind: "failed", error: properties.error }
        : { kind: execution === "interrupted" ? "interrupted" : "succeeded" };
    for (const id of this.delivered) {
      if (!this.outcomes.has(id)) this.settle(id, outcome);
    }
    this.delivered.clear();
    this.runningCompaction = undefined;
  }

  outcome(id: string): OpenCodeV2InboxOutcome | undefined {
    return this.outcomes.get(id);
  }

  private settle(id: string, outcome: OpenCodeV2InboxOutcome): void {
    remember(this.outcomes, id, outcome);
  }
}

function remember<V>(map: Map<string, V>, key: string, value: V): void {
  rememberBounded(map, key, value, MAX_TRACKED);
}


/**
 * Every event type the provider handles or wants to see. The server-side
 * subscription filter passes this list; anything outside it is never
 * delivered while the filter is on. Keep this in step with the switch in
 * `handleEvent` (plus the interactive mapping in the client) and with the
 * drop list in `IGNORED_EVENT_TYPES`.
 *
 * Only public wire types belong here. `session.updated` is a legacy name and
 * `session.error` is a KernelCode event, not an OpenCode one; sending either
 * makes the 2.2.x server reject the whole subscription with a 400.
 */
export const SSE_FILTER_EVENT_TYPES: readonly string[] = [
  ...TEXT_EVENT_TYPES,
  ...TOOL_EVENT_TYPES,
  "session.created",
  "session.renamed",
  "session.moved",
  "session.archived",
  "session.unarchived",
  "session.deleted",
  "session.step.started",
  "session.step.ended",
  "session.step.failed",
  "session.idle",
  "session.status",
  "session.retry.scheduled",
  "session.execution.succeeded",
  "session.execution.interrupted",
  "session.execution.failed",
  "session.inbox.delivered",
  "session.model.selected",
  "session.agent.selected",
  "session.compaction.started",
  "session.compaction.ended",
  "session.compaction.failed",
  // Background commands: the app keeps the stream open while one runs, so the
  // follow-up turn the server starts on exit is not missed.
  "shell.created",
  "shell.exited",
  "permission.asked",
  "permission.replied",
  "form.created",
  "form.replied",
  "form.cancelled",
];
