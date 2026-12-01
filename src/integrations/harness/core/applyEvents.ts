import type { Session } from "../../../features/sessions/model/session";
import { mergeContextUsage } from "../../../features/sessions/model/contextUsage";
import { usageLimitFromError } from "../../../features/sessions/model/usageLimit";
import { lastMatchingBlock } from "./applyHelpers";
import {
  appendBlock,
  appendImage,
  appendStatus,
  finishRole,
  patchStreaming,
  upsertKeyedStatus,
} from "./applyStreams";
import { attachApproval, upsertTool } from "./applyTools";
import {
  beginAgentRun,
  finishAgentRun,
  recordAgentStep,
} from "./applyAgentRuns";
import { upsertTaskList } from "./applyTasks";
import {
  applyTurnEnded,
  failStreaming,
  stopStreaming,
} from "./applyTurn";
import {
  attachDeliverables,
  mergeTurnMetrics,
  upsertPlan,
} from "./applyTurns";
import type { HarnessEvent } from "./types";

/** Apply one delivery batch without copying the transcript for every token. */
export function applyHarnessEvents(
  session: Session,
  events: readonly HarnessEvent[],
): Session {
  let next = session;
  for (let index = 0; index < events.length; index++) {
    const event = events[index];
    if (event.type !== "message.delta" && event.type !== "reasoning.delta") {
      next = applyHarnessEvent(next, event);
      continue;
    }
    const texts = [event.text];
    while (index + 1 < events.length) {
      const following = events[index + 1];
      if (following.type !== event.type) break;
      texts.push(following.text);
      index++;
    }
    next = patchStreaming(
      next,
      event.type === "message.delta" ? "assistant" : "reasoning",
      texts,
      true,
    );
  }
  return next;
}

export function applyHarnessEvent(
  session: Session,
  event: HarnessEvent,
): Session {
  switch (event.type) {
    case "message.delta":
      return patchStreaming(session, "assistant", event.text, true);
    case "message.completed":
      return finishRole(session, "assistant");
    case "image.generated":
      if (!("path" in event)) return session;
      return appendImage(session, event);
    case "reasoning.delta":
      return patchStreaming(session, "reasoning", event.text, true);
    case "reasoning.completed":
      return finishRole(session, "reasoning");
    case "tool.started":
      return upsertTool(session, {
        callId: event.callId,
        title: event.title,
        kind: event.kind,
        status: event.status,
        preview: event.preview,
        paths: event.paths,
        streaming: true,
        agentModel: event.agentModel,
        agentType: event.agentType,
        questions: event.questions,
        question: event.question,
        ...(event.background ? { background: true } : {}),
      });
    case "tool.updated":
      return upsertTool(session, {
        callId: event.callId,
        title: event.title,
        kind: event.kind,
        status: event.status,
        detail: event.detail,
        preview: event.preview,
        paths: event.paths,
        streaming: event.status !== "completed" && event.status !== "failed",
        agentModel: event.agentModel,
        agentType: event.agentType,
        question: event.question,
      });
    case "agent.step":
      return recordAgentStep(session, event);
    case "subagent.started":
      return beginAgentRun(session, event);
    case "subagent.finished":
      return finishAgentRun(session, event);
    case "approval.requested":
      return attachApproval(session, event);
    case "approval.resolved": {
      const blocks = session.blocks.map((block) =>
        block.approval?.requestId === event.requestId
          ? {
              ...block,
              approval: { ...block.approval, decided: event.decision },
            }
          : block,
      );
      return { ...session, blocks };
    }
    case "question.asked":
      return {
        ...session,
        pendingQuestion: {
          requestId: event.requestId,
          questions: event.questions,
          ...(event.title ? { title: event.title } : {}),
          ...(event.autoResolveAt != null
            ? { autoResolveAt: event.autoResolveAt }
            : {}),
        },
      };
    case "question.updated":
      return session.pendingQuestion?.requestId === event.requestId
        ? {
            ...session,
            pendingQuestion: {
              ...session.pendingQuestion,
              autoResolveAt: event.autoResolveAt,
            },
          }
        : session;
    case "question.resolved":
      return session.pendingQuestion?.requestId === event.requestId
        ? { ...session, pendingQuestion: undefined }
        : session;
    case "context":
      return {
        ...session,
        context: mergeContextUsage(session.context, {
          used: event.used,
          window: event.window,
          prompt: event.prompt,
          cached: event.cached,
          generated: event.generated,
          cacheWrite: event.cacheWrite,
          reasoning: event.reasoning,
          estimated: event.estimated,
        }),
      };
    case "turn.metrics":
      return mergeTurnMetrics(session, event);
    case "tasks.updated":
      return upsertTaskList(session, event);
    case "model.selected": {
      const settings = event.effort
        ? { ...session.modelSettings, reasoning_effort: event.effort }
        : session.modelSettings;
      if (session.model === event.model && settings === session.modelSettings) {
        return session;
      }
      return {
        ...session,
        model: event.model,
        ...(settings === session.modelSettings ? {} : { modelSettings: settings }),
      };
    }
    case "deliverables.presented":
      return attachDeliverables(session, event.turn, event.files);
    case "goal.updated": {
      if (event.goal) return { ...session, goal: event.goal };
      const { goal: _cleared, ...rest } = session;
      return rest;
    }
    case "plan.mode":
      return { ...session, planMode: event.active };
    case "background.updated":
      if (event.tasks.length === 0) {
        if (!session.backgroundTasks) return session;
        const { backgroundTasks: _cleared, ...rest } = session;
        return rest;
      }
      return { ...session, backgroundTasks: event.tasks };
    case "plan":
      return upsertPlan(session, event);
    case "session.error":
      return appendBlock(
        failStreaming({
          ...session,
          usageLimit: session.usageLimit ?? usageLimitFromError(event.message),
          // Do not drain remaining messages into the same failed connection.
          queueStatus: session.queuedMessages?.length
            ? "paused"
            : session.queueStatus,
        }),
        {
          id: crypto.randomUUID(),
          role: "system",
          text: event.message,
          notice: "error",
        },
      );
    case "session.providerBound":
      return { ...session, providerSessionId: event.providerSessionId };
    case "session.infoChanged": {
      if (!event.title && !event.directory && event.archived === undefined)
        return session;
      return {
        ...session,
        ...(event.title ? { title: event.title } : {}),
        ...(event.directory ? { cwd: event.directory } : {}),
        ...(event.archived === undefined ? {} : { archived: event.archived }),
      };
    }
    case "session.providerLost":
      return appendBlock(stopStreaming(session), {
        id: crypto.randomUUID(),
        role: "system",
        text: event.message,
        notice: "interrupt",
      });
    case "turn.started": {
      // A provider-owned queued message has no block yet: its `user.message`
      // event appends one when the turn actually consumes it. Binding the
      // previous user block here would relabel that turn as this one.
      if (session.queuedMessages?.some((message) => message.admitted)) {
        return session;
      }
      const index = lastMatchingBlock(
        session.blocks,
        (block) =>
          block.role === "user" &&
          !session.queuedMessages?.some(
            (message) => message.blockId === block.id,
          ),
      );
      if (index < 0) return session;
      const block = session.blocks[index];
      if (block.providerTurnId === event.providerTurnId) return session;
      const blocks = session.blocks.slice();
      blocks[index] = { ...block, providerTurnId: event.providerTurnId };
      return { ...session, blocks };
    }
    case "user.message": {
      const entry = session.queuedMessages?.find(
        (message) =>
          message.admittedId === event.providerMessageId &&
          message.admittedBlock != null,
      );
      if (!entry?.admittedBlock) return session;
      if (
        session.blocks.some((block) => block.id === entry.admittedBlock?.id)
      ) {
        return session;
      }
      const remaining = (session.queuedMessages ?? []).filter(
        (message) => message.id !== entry.id,
      );
      return {
        ...session,
        blocks: [...session.blocks, entry.admittedBlock],
        queuedMessages: remaining.length > 0 ? remaining : undefined,
        queueStatus: remaining.length > 0 ? session.queueStatus : undefined,
        ...(session.editingQueuedMessageId === entry.id
          ? { editingQueuedMessageId: undefined }
          : {}),
        ...(session.sendingQueuedMessageId === entry.id
          ? { sendingQueuedMessageId: undefined }
          : {}),
      };
    }
    case "turn.ended":
      return applyTurnEnded(session, event);
    case "turn.ready":
      return session.busy ? { ...session, turnReady: true } : session;
    case "compaction.started":
      return session.compacting ? session : { ...session, compacting: true };
    case "compaction.ended":
      return session.compacting ? { ...session, compacting: false } : session;
    case "session.configChanged": {
      const modelChanged =
        event.model !== undefined && event.model !== session.model;
      return {
        ...session,
        ...(event.model ? { model: event.model } : {}),
        ...(event.modelSettings
          ? {
              modelSettings: {
                ...session.modelSettings,
                ...event.modelSettings,
              },
            }
          : {}),
        // A window from the previous model says nothing about the new one.
        ...(modelChanged ? { context: undefined } : {}),
      };
    }
    case "status":
      return event.key
        ? upsertKeyedStatus(session, event.key, event.text)
        : appendStatus(session, event.text);
    case "usage.limited":
      return {
        ...session,
        usageLimit: event.resetsAt != null ? { resetsAt: event.resetsAt } : {},
      };
    case "interjection":
      // A visible boundary the user must not miss, so unlike status it never
      // deduplicates and never reads as turn lifecycle.
      return appendBlock(session, {
        id: crypto.randomUUID(),
        role: "system",
        text: event.text,
        interjection: {
          customType: event.customType,
          ...(event.severity ? { severity: event.severity } : {}),
        },
      });
    default:
      return session;
  }
}
