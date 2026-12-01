import type { TurnMetrics } from "../../../../features/sessions/model/session";
import { resolveOpenCodeBinary } from "../../core/child";
import { OpenCodeClient, type OpenCodeMessage } from "./opencodeClient";
import {
  asRecord,
  contextBreakdownFromMessageInfo,
  contextExtrasFromMessageInfo,
  contextUsedFromMessageInfo,
  messageModelIdentity,
  promptTokensFromMessageInfo,
  rememberBounded,
  stringField,
  turnMetricsFromMessageInfo,
} from "./opencodeProtocol";
import { MAX_TURN_METRICS, type Live } from "./opencodeLive";
import { contextWindowForModel } from "./opencodeModels";
import { resolveOpenCodeV2Service } from "./opencodeService";

/**
 * OpenCode reports tokens per assistant message but not the window, so the
 * window comes from the catalog entry for the model that produced it.
 */
export function emitContext(
  live: Live,
  info: Record<string, unknown> | null,
): void {
  const used = contextUsedFromMessageInfo(info);
  const metrics = turnMetricsFromMessageInfo(info);
  const messageId = stringField(info, "id");
  if (metrics && messageId) {
    rememberBounded(
      live.turnMetricsByMessageId,
      messageId,
      metrics,
      MAX_TURN_METRICS,
    );
  }
  // An id-less reading cannot be cached, but it still belongs in this
  // aggregate: emitting it on its own would be overwritten by the cumulative
  // event below and lose its tokens.
  const contributions = [...live.turnMetricsByMessageId.values()];
  if (metrics && !messageId) contributions.push(metrics);
  const aggregate = contributions.reduce<TurnMetrics>(
    (total, current) => ({
      inputTokens: (total.inputTokens ?? 0) + (current.inputTokens ?? 0),
      outputTokens: (total.outputTokens ?? 0) + (current.outputTokens ?? 0),
      cacheReadTokens:
        (total.cacheReadTokens ?? 0) + (current.cacheReadTokens ?? 0),
      cacheWriteTokens:
        (total.cacheWriteTokens ?? 0) + (current.cacheWriteTokens ?? 0),
    }),
    {},
  );
  const aggregateInput =
    (aggregate.inputTokens ?? 0) +
    (aggregate.cacheReadTokens ?? 0) +
    (aggregate.cacheWriteTokens ?? 0);
  const hasAggregate = Object.values(aggregate).some(
    (value) => typeof value === "number" && value > 0,
  );
  if (hasAggregate) {
    aggregate.cacheHitPercent =
      aggregateInput > 0
        ? ((aggregate.cacheReadTokens ?? 0) / aggregateInput) * 100
        : undefined;
    live.onEvent({ type: "turn.metrics", ...aggregate });
  }
  if (used === undefined) return;
  const prompt = promptTokensFromMessageInfo(info);
  const messageSession = stringField(info, "sessionID");
  if (
    prompt !== undefined &&
    live.baselineTokens === undefined &&
    (!messageSession || messageSession === live.openCodeSessionId)
  ) {
    live.baselineTokens = prompt;
  }
  const { providerID, modelID } = messageModelIdentity(info);
  const window =
    providerID && modelID
      ? contextWindowForModel(providerID, modelID)
      : undefined;
  const breakdown = contextBreakdownFromMessageInfo(info);
  const extras = contextExtrasFromMessageInfo(info);
  live.lastContextUsed = used;
  live.contextEpoch += 1;
  live.onEvent({
    type: "context",
    used,
    ...(breakdown
      ? {
          prompt: breakdown.prompt,
          cached: breakdown.cached,
          generated: breakdown.generated,
        }
      : {}),
    ...(extras ?? {}),
    ...(window ? { window } : {}),
  });
}

export type OpenCodeSessionContext = {
  used: number;
  window?: number;
  prompt: number;
  cached: number;
  generated: number;
};

/**
 * Context reading of the last assistant step after the newest completed
 * compaction. A reopened session restores the persisted total; this recovers
 * the prompt/cache/generation split for sessions saved before it existed.
 */
export async function readOpenCodeSessionContext(input: {
  cwd: string;
  providerSessionId: string;
}): Promise<OpenCodeSessionContext | undefined> {
  const { path } = await resolveOpenCodeBinary();
  const service = await resolveOpenCodeV2Service(path, input.cwd);
  const client = new OpenCodeClient(service.url, input.cwd);
  const messages = await client.getMessages(input.providerSessionId);
  const info = latestAssistantUsageInfo(messages);
  if (!info) return undefined;
  const used = contextUsedFromMessageInfo(info);
  const breakdown = contextBreakdownFromMessageInfo(info);
  if (used === undefined || !breakdown) return undefined;
  const { providerID, modelID } = messageModelIdentity(info);
  const window =
    providerID && modelID
      ? contextWindowForModel(providerID, modelID)
      : undefined;
  return { used, ...breakdown, ...(window ? { window } : {}) };
}

/** Newest assistant reading after the last completed compaction. */
function latestAssistantUsageInfo(
  messages: OpenCodeMessage[],
): Record<string, unknown> | undefined {
  let boundary = -1;
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const info = asRecord(messages[index]?.info);
    if (
      stringField(info, "type") === "compaction" &&
      stringField(info, "status") === "completed"
    ) {
      boundary = index;
      break;
    }
  }
  for (let index = messages.length - 1; index > boundary; index -= 1) {
    const info = asRecord(messages[index]?.info);
    const type = stringField(info, "type") ?? stringField(info, "role");
    if (type !== "assistant") continue;
    if (contextUsedFromMessageInfo(info) === undefined) continue;
    return info ?? undefined;
  }
  return undefined;
}
