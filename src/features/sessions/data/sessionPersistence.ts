import { isMonoSession } from "../../monos/model/mono";
import {
  isRemoteProjectPath,
  normalizeProjectPath,
} from "../../projects/model/recents";
import type {
  Block,
  LinkedWorkItem,
  QueuedMessage,
  Session,
} from "../model/session";

import { sanitizeBlock } from "./sessionBlockSanitize";
import type { SessionUpsertPayload } from "./sessionRecord";
import {
  isPersistableId,
  sanitizeQueuedMessages,
} from "./sessionPersistValidation";

/** Last server write stamp seen for each session, used to reject stale saves. */
export const savedUpdatedAt = new Map<string, number>();
/** Last block suffix the server acknowledged for a Mono transcript. */
export const monoSavedBlocks = new Map<string, Block[]>();

/** Only real chats belong in project history — blank tabs stay ephemeral. */
export function shouldPersistSession(session: Session): boolean {
  return (
    !session.ephemeral &&
    !session.inboxAsk &&
    !isRemoteProjectPath(session.cwd) &&
    session.cwd !== "~" &&
    (session.blocks.some((block) => block.role === "user") ||
      (isMonoSession(session.id) &&
        (session.blocks.length > 0 || !!session.monoTranscript)))
  );
}

export function sanitizeLinkedWorkItem(
  value: unknown,
): LinkedWorkItem | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }
  const item = value as Partial<LinkedWorkItem>;
  const kind = item.kind;
  const repo = typeof item.repo === "string" ? item.repo.trim() : "";
  const number = item.number;
  if (
    (kind !== "issue" && kind !== "pr") ||
    !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo) ||
    typeof number !== "number" ||
    !Number.isSafeInteger(number) ||
    number <= 0
  ) {
    return undefined;
  }
  return {
    kind,
    repo,
    number,
    url: `https://github.com/${repo}/${kind === "pr" ? "pull" : "issues"}/${number}`,
  };
}

export function persistableMeta(
  session: Session,
  includeQueue = true,
): Omit<SessionUpsertPayload, "blocks"> {
  const linkedWorkItem = sanitizeLinkedWorkItem(session.linkedWorkItem);
  const queuedMessages = includeQueue
    ? sanitizeQueuedMessages(session.queuedMessages)
    : [];
  const expectedUpdatedAt = savedUpdatedAt.get(session.id);
  return {
    id: session.id,
    cwd: normalizeProjectPath(session.cwd),
    harness: session.harness,
    model: session.model,
    modelSettings: session.modelSettings,
    runtimeMode: session.runtimeMode,
    title: session.title,
    ...(session.sidebarHidden === true ? { sidebarHidden: true } : {}),
    ...(queuedMessages.length
      ? {
          queuedMessages,
          queueStatus: session.queueStatus ?? "active",
        }
      : {}),
    ...(session.providerSessionId && isPersistableId(session.providerSessionId)
      ? { providerSessionId: session.providerSessionId }
      : {}),
    ...(session.context ? { contextUsed: session.context.used } : {}),
    ...(session.context?.window
      ? { contextWindow: session.context.window }
      : {}),
    ...(session.context?.prompt !== undefined
      ? { contextPrompt: session.context.prompt }
      : {}),
    ...(session.context?.cached !== undefined
      ? { contextCached: session.context.cached }
      : {}),
    ...(session.context?.generated !== undefined
      ? { contextGenerated: session.context.generated }
      : {}),
    ...(session.context?.cacheWrite !== undefined
      ? { contextCacheWrite: session.context.cacheWrite }
      : {}),
    ...(session.context?.reasoning !== undefined
      ? { contextReasoning: session.context.reasoning }
      : {}),
    ...(session.branch ? { branch: session.branch } : {}),
    ...(session.worktreeCwd ? { worktreeCwd: session.worktreeCwd } : {}),
    ...(session.worktreeRemoved ? { worktreeRemoved: true } : {}),
    ...(linkedWorkItem ? { linkedWorkItem } : {}),
    ...(session.automationId && isPersistableId(session.automationId)
      ? { automationId: session.automationId }
      : {}),
    ...(expectedUpdatedAt !== undefined ? { expectedUpdatedAt } : {}),
  };
}

export function sanitizeSessionForPersist(
  session: Session,
): SessionUpsertPayload {
  const firstUser = session.blocks.findIndex((block) => block.role === "user");
  return {
    ...persistableMeta(session),
    blocks: session.blocks
      .map((block, index) =>
        sanitizeBlock(
          index === firstUser && session.orchestrationLeadId
            ? { ...block, orchestrationLeadId: session.orchestrationLeadId }
            : block,
        ),
      )
      .filter((block): block is Block => block != null),
  };
}

/**
 * Blocks are replaced, never mutated in place, so identity stands in for
 * content. Serializing the session here instead meant a full deep copy and a
 * `JSON.stringify` of the whole transcript — megabytes on a long chat — on the
 * main thread every time a save was considered. Header fields go through
 * `persistableMeta` so a new persisted column cannot be forgotten here.
 */
const blockTokens = new WeakMap<Block, number>();
const queuedMessageTokens = new WeakMap<QueuedMessage, number>();
let lastBlockToken = 0;
let lastQueuedMessageToken = 0;

function blockToken(block: Block): number {
  const seen = blockTokens.get(block);
  if (seen !== undefined) return seen;
  const token = ++lastBlockToken;
  blockTokens.set(block, token);
  return token;
}

export function persistFingerprint(session: Session): string {
  // Pasted image bytes can be megabytes. Like transcript blocks, queue rows
  // are immutable, so their identity detects edits without serializing bytes.
  const queue = (session.queuedMessages ?? []).map((message) => {
    let token = queuedMessageTokens.get(message);
    if (token === undefined) {
      token = ++lastQueuedMessageToken;
      queuedMessageTokens.set(message, token);
    }
    return token;
  });
  return `${JSON.stringify(persistableMeta(session, false))}|${queue.length ? (session.queueStatus ?? "active") : ""}:${queue.join(",")}|${session.orchestrationLeadId ?? ""}|${session.blocks
    .map(blockToken)
    .join(",")}`;
}
