import type { ApprovalDecision } from "../../core/types";
import {
  questionPromptTitle,
  questionsFromUnknown,
  selectedAnswerLabels,
  settledQuestion,
  type UserQuestion,
  type UserQuestionReply,
} from "../../../../features/sessions/model/userQuestion";
import {
  asRecord,
  permissionTitle,
  previewFromToolPart,
  stringField,
  toOpenCodePermissionReply,
  toolKindFromName,
} from "./opencodeProtocol";
import {
  composeToolTitle,
  extractShellCommand,
  extractToolSkillName,
} from "../../core/preview";
import { liveByThread, type Live } from "./opencodeLive";

export function respondOpenCodeApproval(
  sessionId: string,
  requestId: number,
  decision: ApprovalDecision,
): void {
  const live = liveByThread.get(sessionId);
  const pending = live?.approvals.get(requestId);
  if (!pending) return;
  pending.resolve(decision);
}

export function respondOpenCodeQuestion(
  sessionId: string,
  requestId: number,
  reply: UserQuestionReply,
): void {
  const live = liveByThread.get(sessionId);
  const pending = live?.questions.get(requestId);
  if (!pending) return;
  pending.resolve(reply);
}

export async function handlePermissionAsked(
  live: Live,
  properties: Record<string, unknown>,
): Promise<void> {
  const id =
    stringField(properties, "id") ?? stringField(properties, "requestID");
  if (!id) return;
  if ([...live.approvals.values()].some((pending) => pending.id === id))
    return;
  const permission = stringField(properties, "permission") ?? "tool";
  const patterns = Array.isArray(properties.patterns)
    ? properties.patterns.filter(
        (item): item is string => typeof item === "string",
      )
    : [];
  const metadata = asRecord(properties.metadata) ?? {};
  const callId =
    stringField(asRecord(properties.tool), "callID") ??
    stringField(properties, "callID") ??
    stringField(properties, "toolCallId") ??
    stringField(metadata, "callID") ??
    stringField(metadata, "toolCallId");
  const kind = toolKindFromName(permission, { mcp: false });
  const preview =
    previewFromToolPart({
      id,
      type: "tool",
      tool: permission,
      state: {
        ...metadata,
        input:
          metadata.input ??
          (patterns[0] ? { path: patterns[0] } : undefined),
      },
    }) ??
    (patterns[0]
      ? previewFromToolPart({
          id,
          type: "tool",
          tool: permission,
          state: { input: { path: patterns[0], pattern: patterns[0] } },
        })
      : undefined);
  const title =
    composeToolTitle({
      kind,
      title: permissionTitle(permission, patterns),
      command:
        extractShellCommand(metadata.input) ??
        (permission === "bash" ? patterns[0] : undefined),
      skill: extractToolSkillName(permission, metadata.input),
      path: preview?.path,
      query: preview?.query,
      previewKind: preview?.kind,
    }) || permissionTitle(permission, patterns);
  if (live.planning) {
    const decision =
      kind === "read" || kind === "search" ? "allow" : "deny";
    await live.client.replyPermission(
      id,
      toOpenCodePermissionReply(decision),
    );
    return;
  }
  if (live.runtimeMode === "full-access") {
    await live.client.replyPermission(id, "once");
    return;
  }
  const uiId = live.nextApprovalUiId++;
  const pending = waitApproval(live, uiId, id);
  if (callId) {
    live.onEvent({
      type: "tool.updated",
      callId,
      title,
      kind,
      preview,
    });
  }
  live.onEvent({
    type: "approval.requested",
    requestId: uiId,
    title,
    kind,
    callId,
    preview,
  });
  await pending;
}

export async function handleQuestionAsked(
  live: Live,
  properties: Record<string, unknown>,
): Promise<void> {
  const id =
    stringField(properties, "id") ?? stringField(properties, "requestID");
  if (!id) return;
  if ([...live.questions.values()].some((pending) => pending.id === id))
    return;
  const questions = questionsFromUnknown(properties);
  const uiId = live.nextApprovalUiId++;
  const pending = waitQuestion(live, uiId, id, questions);
  showNextQuestion(live);
  await pending;
}

/** A settled question tool call, for the parent transcript. */
export function settledToolQuestion(
  input: unknown,
  output: unknown,
): ReturnType<typeof settledQuestion> {
  return settledQuestion(questionsFromUnknown(input), output);
}

/**
 * Close a pending approval because the server confirmed it was answered
 * elsewhere. No POST is sent: the request no longer exists.
 */
export function settlePendingApproval(live: Live, requestID: string): void {
  for (const pending of live.approvals.values()) {
    if (pending.id === requestID) {
      pending.resolve("settled");
      return;
    }
  }
}

/** Same for a form answered by another client. */
export function settlePendingQuestion(live: Live, formID: string): void {
  for (const pending of live.questions.values()) {
    if (pending.id === formID) {
      pending.resolve({ kind: "settled" });
      return;
    }
  }
}

export async function waitApproval(
  live: Live,
  uiId: number,
  id: string,
): Promise<void> {
  const decision = await new Promise<ApprovalDecision | "settled">((resolve) => {
    live.approvals.set(uiId, { id, resolve });
  });
  live.approvals.delete(uiId);
  if (decision === "settled") {
    // The server already confirmed the answer (`permission.replied`), so
    // posting again would 404 PermissionNotFoundError.
    live.onEvent({
      type: "approval.resolved",
      requestId: uiId,
      decision: "cancelled",
    });
    return;
  }
  live.onEvent({ type: "approval.resolved", requestId: uiId, decision });
  await live.client.replyPermission(id, toOpenCodePermissionReply(decision));
}

export async function waitQuestion(
  live: Live,
  uiId: number,
  id: string,
  questions: UserQuestion[],
): Promise<void> {
  const reply = await new Promise<UserQuestionReply | { kind: "settled" }>(
    (resolve) => {
      live.questions.set(uiId, { id, questions, resolve });
    },
  );
  live.questions.delete(uiId);
  if (reply.kind === "settled") {
    // `form.replied` already proved the form is settled; replying or
    // deleting it again would 409 FormAlreadySettledError.
    live.onEvent({
      type: "question.resolved",
      requestId: uiId,
      decision: "cancelled",
    });
    showNextQuestion(live);
    return;
  }
  live.onEvent({
    type: "question.resolved",
    requestId: uiId,
    decision: reply.kind,
  });
  showNextQuestion(live);
  if (reply.kind !== "answered") {
    await live.client.rejectQuestion(id);
    return;
  }
  const answers = questions.map((question) =>
    selectedAnswerLabels(question, reply),
  );
  await live.client.replyQuestion(id, answers);
}

export function showNextQuestion(live: Live): void {
  if (live.muteUpdates || live.cancelled) return;
  if (
    live.visibleQuestionId !== null &&
    live.questions.has(live.visibleQuestionId)
  )
    return;
  const next = live.questions.entries().next().value;
  live.visibleQuestionId = next?.[0] ?? null;
  if (!next) return;
  const [requestId, { questions }] = next;
  live.onEvent({
    type: "question.asked",
    requestId,
    title: questionPromptTitle(questions) || "OpenCode question",
    questions,
  });
}
