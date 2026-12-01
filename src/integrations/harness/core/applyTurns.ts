import type {
  Attachment,
  Block,
  Session,
} from "../../../features/sessions/model/session";
import { isReviewablePlan } from "../../../features/sessions/model/plan";
import { resolveModel } from "../../../features/sessions/model/models";
import { basename } from "../../../shared/lib/paths";
import { joinStreamText } from "./streamText";
import { lastMatchingBlock } from "./applyHelpers";
import { appendBlock } from "./applyStreams";
import { settlePendingApprovals } from "./applyTurn";
import type { HarnessEvent } from "./types";

function mergeTurnMetrics(
  session: Session,
  event: Extract<HarnessEvent, { type: "turn.metrics" }>,
): Session {
  let userIndex = -1;
  for (let index = session.blocks.length - 1; index >= 0; index -= 1) {
    if (session.blocks[index].role === "user") {
      userIndex = index;
      break;
    }
  }
  if (userIndex < 0) return session;

  const current = session.blocks[userIndex];
  const metrics = {
    ...(current.turnMetrics ?? {}),
    ...(event.inputTokens != null ? { inputTokens: event.inputTokens } : {}),
    ...(event.outputTokens != null ? { outputTokens: event.outputTokens } : {}),
    ...(event.cacheReadTokens != null
      ? { cacheReadTokens: event.cacheReadTokens }
      : {}),
    ...(event.cacheWriteTokens != null
      ? { cacheWriteTokens: event.cacheWriteTokens }
      : {}),
    ...(event.cacheHitPercent != null
      ? { cacheHitPercent: event.cacheHitPercent }
      : {}),
  };
  const blocks = session.blocks.slice();
  blocks[userIndex] = { ...current, turnMetrics: metrics };
  return { ...session, blocks };
}

function upsertPlan(
  session: Session,
  event: Extract<HarnessEvent, { type: "plan" }>,
): Session {
  const key = event.key?.trim() || undefined;
  const lastUser = lastMatchingBlock(
    session.blocks,
    (block) => block.role === "user",
  );
  const existing = lastMatchingBlock(session.blocks, (block, index) => {
    if (block.role !== "plan") return false;
    if (key) {
      return block.plan?.key === key || (!block.plan?.key && index > lastUser);
    }
    return index > lastUser;
  });
  const streaming = event.streaming ?? false;

  if (existing >= 0) {
    const current = session.blocks[existing];
    const text = event.append
      ? joinStreamText(current.text, event.text)
      : event.text || current.text;
    const blocks = session.blocks.slice();
    blocks[existing] = {
      ...current,
      text,
      streaming,
      plan: {
        ...(current.plan ?? { status: streaming ? "streaming" : "ready" }),
        ...(key ? { key } : {}),
        status: streaming ? "streaming" : "ready",
        ...(!streaming && text ? { originalText: text, edited: false } : {}),
      },
    };
    return { ...session, blocks };
  }

  if (!event.text) return session;
  return appendBlock(session, {
    id: crypto.randomUUID(),
    role: "plan",
    text: event.text,
    streaming,
    plan: {
      ...(key ? { key } : {}),
      status: streaming ? "streaming" : "ready",
      ...(!streaming ? { originalText: event.text } : {}),
    },
  });
}

/**
 * Files the harness declared belong to the turn that produced them, next to
 * whatever the user pinned by hand. A declaration never reorders the list and
 * never repeats a path; a turn the log no longer has falls back to the last
 * user block, which is the turn still in view.
 */
function attachDeliverables(
  session: Session,
  turn: number | undefined,
  files: readonly { path: string; description?: string }[],
): Session {
  const ownTurn =
    turn == null
      ? -1
      : lastMatchingBlock(
          session.blocks,
          (block) =>
            block.role === "user" && block.providerTurnId === String(turn),
        );
  const index =
    ownTurn >= 0
      ? ownTurn
      : lastMatchingBlock(session.blocks, (block) => block.role === "user");
  if (index < 0) return session;
  const block = session.blocks[index];
  const current = block.deliverables ?? [];
  const seen = new Set(current.map((entry) => entry.path));
  const added: { path: string; name: string }[] = [];
  for (const file of files) {
    const path = file.path.trim();
    if (!path || seen.has(path)) continue;
    seen.add(path);
    added.push({ path, name: basename(path) });
  }
  if (added.length === 0) return session;
  const blocks = session.blocks.slice();
  blocks[index] = { ...block, deliverables: [...current, ...added] };
  return { ...session, blocks };
}

type UserTurnExtra = {
  secondOpinion?: Block["secondOpinion"];
  noteCard?: Block["noteCard"];
  ciContext?: string;
  internal?: boolean;
  kernelcode?: boolean;
  intent?: Block["intent"];
  appRequestId?: string;
  monoSessionCompletion?: Block["monoSessionCompletion"];
};

function userTurnFields(extra?: UserTurnExtra) {
  return {
    ...(extra?.secondOpinion ? { secondOpinion: extra.secondOpinion } : {}),
    ...(extra?.noteCard ? { noteCard: extra.noteCard } : {}),
    ...(extra?.ciContext ? { ciContext: extra.ciContext } : {}),
    ...(extra?.internal ? { internal: true } : {}),
    ...(extra?.kernelcode ? { kernelcode: true } : {}),
    ...(extra?.intent ? { intent: extra.intent } : {}),
    ...(extra?.appRequestId ? { appRequestId: extra.appRequestId } : {}),
    ...(extra?.monoSessionCompletion
      ? { monoSessionCompletion: extra.monoSessionCompletion }
      : {}),
  };
}

function turnModelFields(session: Session) {
  const model = resolveModel(session.harness, session.model);
  return {
    turnModel: {
      harness: session.harness,
      id: session.model,
      name: model.name,
    },
  };
}

export function appendUser(
  session: Session,
  text: string,
  attachments: Attachment[] = [],
  extra?: UserTurnExtra,
): Session {
  session = settlePendingApprovals(session);
  return appendBlock(
    { ...session, busy: true, turnReady: false },
    {
      id: crypto.randomUUID(),
      role: "user",
      text,
      startedAt: Date.now(),
      ...turnModelFields(session),
      ...(attachments.length > 0 ? { attachments } : {}),
      ...userTurnFields(extra),
    },
  );
}

/** Append a follow-up user message during an active turn without sealing streams. */
export function appendSteerUser(
  session: Session,
  text: string,
  attachments: Attachment[] = [],
  extra?: UserTurnExtra,
): Session {
  return {
    ...session,
    busy: true,
    blocks: [
      ...session.blocks,
      {
        id: crypto.randomUUID(),
        role: "user",
        text,
        sentAt: Date.now(),
        ...turnModelFields(session),
        ...(attachments.length > 0 ? { attachments } : {}),
        ...userTurnFields(extra),
      },
    ],
  };
}

/**
 * Harnesses without a structured plan event return their plan as the final
 * assistant message. Convert only that final message after the turn has
 * actually ended; progress commentary earlier in the turn must stay normal
 * assistant text.
 */
export function promoteLastAssistantToPlan(
  session: Session,
  key?: string,
): Session {
  let lastUser = -1;
  for (let index = session.blocks.length - 1; index >= 0; index -= 1) {
    if (session.blocks[index].role === "user") {
      lastUser = index;
      break;
    }
  }

  if (
    session.blocks.some(
      (block, index) => index > lastUser && block.role === "plan",
    )
  ) {
    return session;
  }

  let assistant = -1;
  for (let index = session.blocks.length - 1; index > lastUser; index -= 1) {
    const block = session.blocks[index];
    if (block.role === "assistant" && block.text.trim()) {
      assistant = index;
      break;
    }
  }
  if (assistant < 0) return session;

  const blocks = session.blocks.slice();
  const block = blocks[assistant];
  if (!isReviewablePlan(block.text)) return session;
  blocks[assistant] = {
    ...block,
    role: "plan",
    streaming: false,
    plan: {
      ...(key ? { key } : {}),
      status: "ready",
      originalText: block.text,
      edited: false,
    },
  };
  return { ...session, blocks };
}

export { attachDeliverables, mergeTurnMetrics, upsertPlan };
