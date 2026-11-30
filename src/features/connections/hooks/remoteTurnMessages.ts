import type {
  ApprovalDecision,
  UserQuestionReply,
} from "../../../integrations/harness";
import type { HostCommand, RemoteAttachment } from "../model/protocol";

export type RemoteMessageBuilder = (
  id: string,
  text: string,
  commandId?: string,
  attachments?: RemoteAttachment[],
  intent?: "default" | "plan" | "build",
  draftBlockId?: string,
  planBlockId?: string,
) => Extract<HostCommand, { type: "send" | "compact" }>;

/** `/compact` is only special when nothing else qualifies it: no attachments,
 * no draft or plan block and no explicit non-default intent. */
export function remoteTurnMessage(
  id: string,
  text: string,
  commandId: string = crypto.randomUUID(),
  attachments: RemoteAttachment[] = [],
  intent: "default" | "plan" | "build" = "default",
  draftBlockId?: string,
  planBlockId?: string,
): Extract<HostCommand, { type: "send" | "compact" }> {
  return text.trim().toLowerCase() === "/compact" &&
    !attachments.length &&
    !draftBlockId &&
    intent === "default"
    ? { type: "compact", commandId, sessionId: id }
    : {
        type: "send",
        commandId,
        sessionId: id,
        text,
        attachments,
        intent,
        ...(draftBlockId ? { draftBlockId } : {}),
        ...(planBlockId ? { planBlockId } : {}),
      };
}

export function remoteCancelCommand(
  sessionId: string,
  runId: string,
): Extract<HostCommand, { type: "cancel" }> {
  return { type: "cancel", commandId: crypto.randomUUID(), sessionId, runId };
}

export function remoteApproveCommand(
  sessionId: string,
  runId: string,
  requestId: number,
  decision: ApprovalDecision,
): Extract<HostCommand, { type: "approve" }> {
  return {
    type: "approve",
    commandId: crypto.randomUUID(),
    sessionId,
    runId,
    requestId,
    decision,
  };
}

export function remoteAnswerCommand(
  sessionId: string,
  runId: string,
  requestId: number,
  reply: UserQuestionReply,
): Extract<HostCommand, { type: "answer" }> {
  return {
    type: "answer",
    commandId: crypto.randomUUID(),
    sessionId,
    runId,
    requestId,
    reply,
  };
}
