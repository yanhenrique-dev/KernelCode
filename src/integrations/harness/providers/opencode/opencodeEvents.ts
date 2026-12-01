import { emitPostCompactionContext } from "./opencodeCompactionContext";
import {
  asRecord,
  eventSessionId,
  openCodeSessionErrorNotice,
  stringField,
} from "./opencodeProtocol";
import {
  IGNORED_EVENT_TYPES,
  recordUnknownEvent,
} from "./opencodeV2Events";
import { finishActiveTurn, type Live } from "./opencodeLive";
import { gateAwaitedInbox } from "./opencodeInbox";
import { contextWindowFor } from "./opencodeModels";
import {
  applyStep,
  applyTextEvent,
  buildToolPart,
} from "./opencodeParts";
import {
  applySnapshot,
  emitTool,
} from "./opencodeTranscript";
import { handleSubagentV2 } from "./opencodeSubagents";
import {
  applyExternalSessionChange,
  applySessionLifecycle,
  applyShellEvent,
  childCompletionStatus,
  isDescendantSession,
  isNativePartEvent,
} from "./opencodeRouting";
import {
  handlePermissionAsked,
  handleQuestionAsked,
  settlePendingApproval,
  settlePendingQuestion,
} from "./opencodeInteractions";
import { logDebug } from "../../../../shared/lib/log";

export async function handleEvent(
  live: Live,
  event: Record<string, unknown>,
): Promise<void> {
  const type = typeof event.type === "string" ? event.type : "";
  const properties = asRecord(event.properties) ?? {};
  if (!type || IGNORED_EVENT_TYPES.has(type)) return;
  live.lastEventAt = Date.now();

  if (applyShellEvent(type, properties, event)) return;
  if (applySessionLifecycle(live, type, properties)) return;

  // Multi-client coherence: another client may rename, move, archive or
  // delete the bound session between turns. Reflect the server's truth before
  // turn routing filters events for foreign sessions out.
  if (
    (type === "session.renamed" ||
      type === "session.moved" ||
      type === "session.archived" ||
      type === "session.unarchived" ||
      type === "session.deleted" ||
      type === "session.model.selected" ||
      type === "session.agent.selected") &&
    eventSessionId(event) === live.openCodeSessionId
  ) {
    applyExternalSessionChange(live, type, properties);
    return;
  }

  const payloadSessionId = eventSessionId(event);
  if (payloadSessionId && payloadSessionId !== live.openCodeSessionId) {
    // A child that goes idle or fails is done, whoever spawned it. Say so
    // before the filter below drops the event: the parent's row needs it to
    // stop animating, and the parent's own turn must stay untouched.
    const childCallId = live.subagentSessions.get(payloadSessionId);
    const childStatus = childCompletionStatus(type, properties);
    if (childCallId && childStatus) {
      live.onEvent({
        type: "subagent.finished",
        parentSessionId: live.openCodeSessionId,
        childSessionId: payloadSessionId,
        status: childStatus,
        callId: childCallId,
      });
    }
    if (isNativePartEvent(type)) {
      handleSubagentV2(live, payloadSessionId, type, properties);
      return;
    }
    // Only blocking interactions and their confirmations are forwarded
    // otherwise. In particular, a child's idle/error event must never finish
    // the parent's active turn.
    if (
      type !== "permission.asked" &&
      type !== "question.asked" &&
      type !== "permission.replied" &&
      type !== "form.replied" &&
      type !== "form.cancelled"
    )
      return;
    const turn = live.turnDone;
    if (!(await isDescendantSession(live, payloadSessionId))) return;
    if (live.muteUpdates || live.turnDone !== turn) return;
  } else {
    live.inbox.observe(type, properties);
    if (gateAwaitedInbox(live, type, properties)) return;
  }

  switch (type) {
    case "session.step.started":
    case "session.step.ended":
    case "session.step.failed":
      applyStep(live, type, properties);
      break;
    case "session.text.started":
    case "session.text.delta":
    case "session.text.ended":
    case "session.reasoning.started":
    case "session.reasoning.delta":
    case "session.reasoning.ended":
      applyTextEvent(live, type, properties);
      break;
    case "session.tool.input.started":
    case "session.tool.called":
    case "session.tool.progress":
    case "session.tool.success":
    case "session.tool.failed": {
      const part = buildToolPart(live, type, properties);
      if (part) {
        live.partById.set(part.id, part);
        emitTool(live, part);
      }
      break;
    }
    case "session.snapshot":
      applySnapshot(live, properties);
      break;
    case "permission.asked":
      await handlePermissionAsked(live, properties);
      break;
    case "question.asked":
      await handleQuestionAsked(live, properties);
      break;
    case "permission.replied": {
      // Confirmation that a permission is settled, possibly answered by
      // another client. The provider id lives in `requestID`, not `id`.
      const requestID =
        stringField(properties, "requestID") ?? stringField(properties, "id");
      if (requestID) settlePendingApproval(live, requestID);
      break;
    }
    case "form.replied": {
      const formID =
        stringField(properties, "id") ?? stringField(properties, "formID");
      if (formID) settlePendingQuestion(live, formID);
      break;
    }
    case "form.cancelled": {
      const formID =
        stringField(properties, "id") ?? stringField(properties, "formID");
      if (formID) settlePendingQuestion(live, formID);
      break;
    }
    case "session.execution.succeeded":
    case "session.execution.interrupted":
      if (live.activeTurn) {
        finishActiveTurn(live, [
          { type: "message.completed" },
          { type: "reasoning.completed" },
        ]);
      }
      break;
    case "session.execution.failed": {
      const notice = openCodeSessionErrorNotice(properties.error);
      if (notice) live.onEvent({ type: "session.error", message: notice });
      if (live.turnDone) finishActiveTurn(live);
      break;
    }
    case "session.status": {
      const status = asRecord(properties.status);
      const statusType = stringField(status, "type");
      if (statusType === "retry") {
        const message = stringField(status, "message");
        if (message) live.onEvent({ type: "status", text: message });
        break;
      }
      if (statusType === "idle" && live.activeTurn) {
        finishActiveTurn(live, [
          { type: "message.completed" },
          { type: "reasoning.completed" },
        ]);
      }
      break;
    }
    case "session.idle": {
      if (live.activeTurn) {
        finishActiveTurn(live, [
          { type: "message.completed" },
          { type: "reasoning.completed" },
        ]);
      }
      break;
    }
    case "session.error": {
      // An aborted run is the user's own stop: close the turn without an
      // error block.
      const notice = openCodeSessionErrorNotice(properties.error);
      if (notice) live.onEvent({ type: "session.error", message: notice });
      // A stale failure with nothing waiting must not be saved as the next
      // turn's completion.
      if (live.turnDone) {
        finishActiveTurn(live);
      }
      break;
    }
    case "session.retry.scheduled": {
      const error = asRecord(properties.error);
      const attempt =
        typeof properties.attempt === "number" ? properties.attempt : undefined;
      const reason = stringField(error, "message");
      const text = `Retrying${attempt ? ` (attempt ${attempt})` : ""}${reason ? `: ${reason}` : ""}`;
      live.onEvent({ type: "status", text });
      break;
    }
    case "session.inbox.delivered":
      // Consumed by the inbox observer and the await gate, not the UI.
      break;
    case "session.compaction.started":
      live.onEvent({ type: "compaction.started" });
      break;
    case "session.compaction.ended":
      live.onEvent({ type: "compaction.ended" });
      void emitPostCompactionContext(
        live,
        properties,
        contextWindowFor(properties),
      ).catch((error: unknown) =>
        logDebug("opencode post-compaction context", error),
      );
      break;
    case "session.compaction.failed":
      live.onEvent({ type: "compaction.ended" });
      break;
    default:
      recordUnknownEvent(type);
      break;
  }
}
