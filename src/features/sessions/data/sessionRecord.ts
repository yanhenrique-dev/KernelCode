import type { ContextUsage } from "../model/contextUsage";
import type {
  Block,
  HarnessId,
  LinkedWorkItem,
  MessageQueueStatus,
  QueuedMessage,
  RuntimeMode,
  Session,
} from "../model/session";
import { HARNESSES, normalizeRuntimeMode } from "../model/session";

import type { OrchestrationSummary } from "../../orchestration/model/orchestrationSummary";

import { sanitizeBlock } from "./sessionBlockSanitize";
import { sanitizeLinkedWorkItem, savedUpdatedAt } from "./sessionPersistence";
import {
  isPersistableId,
  sanitizeQueuedMessages,
} from "./sessionPersistValidation";

export type SessionSummary = {
  sidebarHidden?: boolean;
  orchestrationLeadId?: string;
  orchestration?: OrchestrationSummary;
  id: string;
  cwd: string;
  harness: HarnessId;
  model: string;
  runtimeMode: RuntimeMode;
  title: string;
  providerSessionId?: string;
  branch?: string;
  worktreeCwd?: string;
  worktreeRemoved?: boolean;
  repo?: string;
  additions?: number;
  deletions?: number;
  createdAt: number;
  updatedAt: number;
  archived?: boolean;
  pinned?: boolean;
  draft?: boolean;
  linkedWorkItem?: LinkedWorkItem;
  automationId?: string;
  /** Server `updatedAt` this window loaded; a newer value means another window wrote first. */
  expectedUpdatedAt?: number;
};

export type SessionRecord = {
  sidebarHidden?: boolean;
  monoTranscript?: Session["monoTranscript"];
  orchestrationLeadId?: string;
  id: string;
  cwd: string;
  harness: string;
  model: string;
  modelSettings: Record<string, string>;
  runtimeMode: string;
  title: string;
  providerSessionId?: string | null;
  providerAccountId?: string | null;
  blocks: Block[];
  queuedMessages?: QueuedMessage[];
  queueStatus?: MessageQueueStatus;
  contextUsed?: number | null;
  contextWindow?: number | null;
  contextPrompt?: number | null;
  contextCached?: number | null;
  contextGenerated?: number | null;
  contextCacheWrite?: number | null;
  contextReasoning?: number | null;
  branch?: string | null;
  worktreeCwd?: string | null;
  worktreeRemoved?: boolean;
  linkedWorkItem?: LinkedWorkItem | null;
  automationId?: string | null;
  createdAt: number;
  updatedAt: number;
};

export type SessionUpsertPayload = {
  sidebarHidden?: boolean;
  id: string;
  cwd: string;
  harness: string;
  model: string;
  modelSettings: Record<string, string>;
  runtimeMode: string;
  title: string;
  providerSessionId?: string;
  providerAccountId?: string;
  blocks: Block[];
  queuedMessages?: QueuedMessage[];
  queueStatus?: MessageQueueStatus;
  contextUsed?: number;
  contextWindow?: number;
  contextPrompt?: number;
  contextCached?: number;
  contextGenerated?: number;
  contextCacheWrite?: number;
  contextReasoning?: number;
  branch?: string;
  worktreeCwd?: string;
  worktreeRemoved?: boolean;
  linkedWorkItem?: LinkedWorkItem;
  automationId?: string;
};

export type SessionSearchHit = {
  kind: "conversation" | "message";
  sessionId: string;
  cwd: string;
  harness: string;
  title: string;
  updatedAt: number;
  blockId?: string;
  role?: string;
  preview: string;
};

export type SessionSearchResult = {
  hits: SessionSearchHit[];
  truncated: boolean;
};

export type MonoTranscriptPage = {
  blocks: Block[];
  before: number | null;
  hasNewer: boolean;
};

export function normalizeSummary(summary: SessionSummary): SessionSummary {
  const linkedWorkItem = sanitizeLinkedWorkItem(summary.linkedWorkItem);
  return {
    ...summary,
    harness: asHarness(summary.harness),
    runtimeMode: asRuntimeMode(summary.runtimeMode),
    ...(summary.providerSessionId
      ? { providerSessionId: summary.providerSessionId }
      : {}),
    ...(summary.branch ? { branch: summary.branch } : {}),
    ...(summary.repo ? { repo: summary.repo } : {}),
    additions: summary.additions ?? 0,
    deletions: summary.deletions ?? 0,
    archived: summary.archived || undefined,
    pinned: summary.pinned || undefined,
    draft: summary.draft || undefined,
    sidebarHidden: summary.sidebarHidden === true || undefined,
    linkedWorkItem,
    ...(typeof summary.automationId === "string" &&
    isPersistableId(summary.automationId)
      ? { automationId: summary.automationId }
      : {}),
  };
}

export function recordToSession(record: SessionRecord): Session {
  savedUpdatedAt.set(record.id, record.updatedAt);
  const blocks = Array.isArray(record.blocks)
    ? record.blocks
        .map((block) => sanitizeBlock(block, { hydrate: true }))
        .filter((block): block is Block => block != null)
    : [];
  const linkedWorkItem = sanitizeLinkedWorkItem(record.linkedWorkItem);
  const queuedMessages = sanitizeQueuedMessages(record.queuedMessages);
  return {
    id: record.id,
    sidebarHidden: record.sidebarHidden === true || undefined,
    cwd: record.cwd,
    harness: asHarness(record.harness),
    model: record.model,
    modelSettings:
      record.modelSettings && typeof record.modelSettings === "object"
        ? record.modelSettings
        : {},
    runtimeMode: asRuntimeMode(record.runtimeMode),
    title: record.title,
    blocks,
    // A restart interrupted the active turn. Let the user resume pending work.
    ...(queuedMessages.length
      ? { queuedMessages, queueStatus: "paused" as const }
      : {}),
    ...(record.monoTranscript ? { monoTranscript: record.monoTranscript } : {}),
    busy: false,
    compacting: false,
    orchestrationLeadId:
      record.orchestrationLeadId ??
      blocks.find(
        (block) =>
          block.orchestrationLeadId && block.orchestrationLeadId !== record.id,
      )?.orchestrationLeadId,
    ...(record.providerSessionId
      ? { providerSessionId: record.providerSessionId }
      : {}),
    ...(record.providerAccountId
      ? { providerAccountId: record.providerAccountId }
      : {}),
    ...(record.branch ? { branch: record.branch } : {}),
    ...(record.worktreeCwd ? { worktreeCwd: record.worktreeCwd } : {}),
    ...(record.worktreeRemoved ? { worktreeRemoved: true } : {}),
    ...(linkedWorkItem ? { linkedWorkItem } : {}),
    ...(record.automationId && isPersistableId(record.automationId)
      ? { automationId: record.automationId }
      : {}),
    ...(contextFromRecord(record) ?? {}),
  };
}

/**
 * Last known reading from a stored session. The harness re-reports on the next
 * turn, so this only has to survive until then.
 */
function contextFromRecord(
  record: SessionRecord,
): { context: ContextUsage } | undefined {
  const used = record.contextUsed;
  if (typeof used !== "number" || !Number.isFinite(used) || used <= 0) {
    return undefined;
  }
  const window = record.contextWindow;
  const prompt = finiteCount(record.contextPrompt);
  const cached = finiteCount(record.contextCached);
  const generated = finiteCount(record.contextGenerated);
  const cacheWrite = finiteCount(record.contextCacheWrite);
  const reasoning = finiteCount(record.contextReasoning);
  return {
    context: {
      used,
      ...(typeof window === "number" && Number.isFinite(window) && window > 0
        ? { window }
        : {}),
      ...(prompt !== undefined ? { prompt } : {}),
      ...(cached !== undefined ? { cached } : {}),
      ...(generated !== undefined ? { generated } : {}),
      ...(cacheWrite !== undefined ? { cacheWrite } : {}),
      ...(reasoning !== undefined ? { reasoning } : {}),
    },
  };
}

/** Non-negative persisted count, or undefined for NULL/garbage. */
function finiteCount(value: number | null | undefined): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : undefined;
}

function asHarness(value: string): HarnessId {
  return (HARNESSES as string[]).includes(value)
    ? (value as HarnessId)
    : "opencode";
}

function asRuntimeMode(value: string): RuntimeMode {
  return normalizeRuntimeMode(value);
}
