import {
  composeToolTitle,
  isEditTool,
  isExecuteTool,
  isWeakToolTitle,
} from "../../../integrations/harness/core/preview";
import { displayPath } from "../../../shared/lib/paths";
import { t as enT, type Translate } from "../../../shared/lib/locale";
import type { Block } from "./session";

const enTranslate: Translate = (key, vars) => enT("en", key, vars);

export type ToolCallState = "pending" | "accepted" | "rejected";

export function needsApproval(block: Block): boolean {
  return !!block.approval && !block.approval.decided;
}

/** Statuses a provider uses for a call that did not work. */
export function isFailedStatus(status?: string): boolean {
  const value = status?.toLowerCase() ?? "";
  return (
    value === "failed" ||
    value === "error" ||
    value === "cancelled" ||
    value === "canceled"
  );
}

export function toolCallState(block: Block): ToolCallState {
  const status = block.tool?.status?.toLowerCase() ?? "";
  const decided = block.approval?.decided;

  if (decided === "deny") return "rejected";
  if (isFailedStatus(status)) return "rejected";
  if (needsApproval(block)) return "pending";
  if (status === "completed" || status === "success") return "accepted";
  if (
    block.streaming ||
    status === "in_progress" ||
    status === "pending" ||
    status === "running"
  ) {
    return "pending";
  }
  if (
    decided === "allow" ||
    decided === "always" ||
    decided === "cancelled" ||
    !status
  ) {
    return "accepted";
  }
  return "pending";
}

export type ToolActivityPhase = "waiting" | "running" | "done" | "failed";

/**
 * The state a row's copy speaks from. `toolCallState` folds running and
 * waiting-for-approval into "pending"; the action label needs both apart.
 */
export function toolActivityPhase(block: Block): ToolActivityPhase {
  const status = block.tool?.status?.toLowerCase() ?? "";
  if (block.approval?.decided === "deny" || isFailedStatus(status))
    return "failed";
  if (needsApproval(block)) return "waiting";
  if (
    block.streaming ||
    status === "in_progress" ||
    status === "pending" ||
    status === "running"
  )
    return "running";
  return "done";
}

type ActivityLabelKey = Parameters<Translate>[0];

const ACTIVITY_LABEL_KEYS: Record<
  "edit" | "shell",
  Record<ToolActivityPhase, ActivityLabelKey>
> = {
  edit: {
    waiting: "transcript.activity.edit_waiting",
    running: "transcript.activity.edit_running",
    done: "transcript.activity.edit_done",
    failed: "transcript.activity.edit_failed",
  },
  shell: {
    waiting: "transcript.activity.shell_waiting",
    running: "transcript.activity.shell_running",
    done: "transcript.activity.shell_done",
    failed: "transcript.activity.shell_failed",
  },
};

/**
 * What a tool row says, in the state's tense. File edits and shell commands get
 * a sentence instead of the provider's raw tool name (`write`, `bash`); every
 * other tool keeps the label the transcript already had.
 */
export function toolActivityLabel(
  block: Block,
  phase: ToolActivityPhase,
  tr: Translate = enTranslate,
): string | null {
  const kind = block.tool?.kind;
  const title = block.text || block.tool?.title;
  if (isExecuteTool(kind, title)) return tr(ACTIVITY_LABEL_KEYS.shell[phase]);
  if (isEditTool(kind, title, block.tool?.preview))
    return tr(ACTIVITY_LABEL_KEYS.edit[phase]);
  return null;
}

/** Providers name this tool `question` (or one of its aliases). */
const QUESTION_TOOL = /^(?:question|ask_question|ask_user_question)$/i;

function isQuestionKind(kind?: string): boolean {
  return QUESTION_TOOL.test(kind ?? "");
}

function askedQuestionCount(block: Block): number {
  return (
    block.tool?.question?.questions.length ??
    block.tool?.questions?.length ??
    0
  );
}

export function isQuestionTool(block: Block): boolean {
  return (
    isQuestionKind(block.tool?.kind) ||
    QUESTION_TOOL.test(block.text || block.tool?.title || "")
  );
}

export function toolCallLabel(
  block: Block,
  cwd?: string,
  tr: Translate = enTranslate,
): string {
  const preview = block.tool?.preview;
  const path = preview?.path
    ? displayPath(preview.path, cwd)
    : preview?.fileName;
  const composed = composeToolTitle({
    kind: block.tool?.kind,
    title: block.text || block.tool?.title,
    path,
    query: preview?.query,
    previewKind: preview?.kind,
    cwd,
  });
  // The harness sends the raw tool name. Translate it at the UI boundary so
  // the integrations layer stays locale-free.
  if (isQuestionTool(block) || isQuestionKind(composed)) {
    // A question call is a form being prepared until its result comes back.
    // Saying "question" with a spinner reads like a generic tool; name the
    // work instead, then keep the settled label short.
    if (toolActivityPhase(block) === "running") {
      return tr("transcript.tool.question_preparing");
    }
    const many = askedQuestionCount(block) > 1;
    return tr(
      many ? "transcript.tool.question_other" : "transcript.tool.question",
    );
  }
  return composed || tr("transcript.working_cap");
}

export function isIncompleteTool(
  block: Block,
  label: string,
  state: ToolCallState,
): boolean {
  if (state !== "pending") return false;
  const kind = block.tool?.kind?.toLowerCase();
  if (kind && kind !== "other") return false;
  if (
    block.tool?.preview?.path ||
    block.tool?.preview?.query ||
    block.tool?.preview?.lines?.length
  ) {
    return false;
  }
  return !label || isWeakToolTitle(label);
}

export function isHiddenTool(block: Block): boolean {
  if (block.role !== "tool" && block.role !== "approval") return false;
  // Harnesses also publish todo mutations as ordinary tool calls. The
  // canonical tasks block is the user-facing representation, so keep the
  // provider-internal call out of the activity stack.
  if (block.tool?.kind?.toLowerCase() === "tasks") return true;
  if (
    isEditTool(
      block.tool?.kind,
      block.text || block.tool?.title,
      block.tool?.preview,
    )
  ) {
    return false;
  }
  const state = toolCallState(block);
  return isIncompleteTool(block, toolCallLabel(block), state);
}

/**
 * Canonical verb for a write-preview row, so edits read as "Edit src/app.ts"
 * alongside "Read" and "Find". Harnesses phrase these in past tense, hence the
 * doubled-up forms.
 */
export function editVerb(label: string, tr: Translate = enTranslate): string {
  const word = label.trim().split(/\s+/)[0]?.toLowerCase() ?? "";
  if (/^(delete|deleted|remove|removed)$/.test(word))
    return tr("transcript.verb.delete");
  if (/^(move|moved|rename|renamed)$/.test(word))
    return tr("transcript.verb.move");
  if (/^(create|created|add|added|new)$/.test(word))
    return tr("transcript.verb.create");
  if (/^(write|wrote|writing)$/.test(word)) return tr("transcript.verb.write");
  return tr("transcript.verb.edit");
}
