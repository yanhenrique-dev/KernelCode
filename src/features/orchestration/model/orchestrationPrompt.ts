import type {
  HarnessId,
  Session,
} from "../../sessions/model/session";
import { pathKey } from "../../../shared/lib/paths";
import { loadLocale, t as translate } from "../../../shared/lib/locale";
import type {
  ApprovalDecision,
} from "../../../integrations/harness/core/types";
import type { UserQuestionReply } from "../../sessions/model/userQuestion";
import type {
  OrchestrationRun,
  OrchestrationTask,
  OrchestrationWorkspace,
} from "./orchestrationState";

export type ControlOutcome = {
  status: "completed" | "failed" | "cancelled";
  text: string;
  error?: string;
};
export type WorkerPreparation = {
  scratchDir?: string;
  workspace: OrchestrationWorkspace;
};
export type OrchestrationHost = {
  session(id: string): Session | undefined;
  sessions(): Session[];
  choices(): { harness: HarnessId; models: { id: string; name: string }[] }[];
  createWorker(
    run: OrchestrationRun,
    task: OrchestrationTask,
  ): Promise<WorkerPreparation>;
  integrateWorker(
    run: OrchestrationRun,
    task: OrchestrationTask,
  ): Promise<{ files: string[]; alreadyApplied: number }>;
  /** Returns false when unreviewed changes require the worktree to be kept. */
  cleanupWorker(
    run: OrchestrationRun,
    task: OrchestrationTask,
    onlyIfUnchanged: boolean,
  ): Promise<boolean>;
  submit(
    id: string,
    text: string,
    done: (outcome: ControlOutcome) => void,
  ): void;
  stop(id: string): Promise<void>;
  /** Redirect a worker mid-turn, without discarding what it has already done. */
  steer(id: string, text: string): Promise<void>;
  /** Answer on a worker's behalf; the lead, not the user, decides. */
  respondApproval(
    id: string,
    requestId: number,
    decision: ApprovalDecision,
  ): void;
  answerQuestion(id: string, requestId: number, reply: UserQuestionReply): void;
};

/**
 * One comparison form for scopes returned by Rust and paths reported by a
 * harness. Windows canonicalize uses the extended `\\?\D:\...` form while
 * providers usually report `D:\...`; both must describe the same location.
 */
export function orchestrationPathKey(value: string): string {
  let slashed = value.replace(/\\/g, "/");
  if (/^\/\/\?\/unc\//i.test(slashed)) slashed = `//${slashed.slice(8)}`;
  else if (/^\/\/\?\/[a-z]:\//i.test(slashed)) slashed = slashed.slice(4);

  const prefix = slashed.startsWith("//")
    ? "//"
    : /^[A-Za-z]:\//.test(slashed)
      ? slashed.slice(0, 3)
      : slashed.startsWith("/")
        ? "/"
        : "";
  const parts: string[] = [];
  for (const part of slashed.slice(prefix.length).split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") parts.pop();
    else parts.push(part);
  }
  return pathKey(`${prefix}${parts.join("/")}` || ".");
}

export const scopeContains = (scope: string, path: string): boolean =>
  path === scope || path.startsWith(scope.endsWith("/") ? scope : `${scope}/`);

export function scopesOverlap(a: string[], b: string[]): boolean {
  return a.some((left) => {
    const leftKey = orchestrationPathKey(left);
    return b.some((right) => {
      const rightKey = orchestrationPathKey(right);
      return (
        scopeContains(leftKey, rightKey) || scopeContains(rightKey, leftKey)
      );
    });
  });
}
export const activeTask = (task: OrchestrationTask): boolean =>
  task.status === "running" || task.status === "cancelling";
export const sameCheckout = (a: string, b: string): boolean =>
  pathKey(a.replace(/\\/g, "/")) === pathKey(b.replace(/\\/g, "/"));
export const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);
/** Run/task error text reaches the sidebar and the lead card; keep it localized. */
export const tr = (
  key: Parameters<typeof translate>[1],
  vars?: Record<string, string | number>,
): string => translate(loadLocale(), key, vars);

export const recoveryTurn = (reason: string): string =>
  `Continue the existing assignment from its retained worker checkout. The previous turn was stopped because the orchestration run was interrupted: ${reason}\n\nInspect the current files and prior conversation before acting. Preserve completed work, do not repeat destructive or external operations, remain inside the assigned write scope, run the remaining focused checks, and report what was already done versus what you completed now.`;

export const ASSIGNMENT_BLOCK =
  /(?:\r?\n[ \t]*)*<kernelcode_assignment\b[^>]*>[\s\S]*?<\/kernelcode_assignment>/gi;

/** Prompt the worker receives, including the envelope the transcript hides. */
export function workerTurnPrompt(
  prompt: string,
  files: string[],
  scratchDir?: string,
): string {
  const scratch = scratchDir
    ? ` Temporary helpers and test output may be written in your private scratch directory: ${JSON.stringify(scratchDir)}. TMPDIR, TMP and TEMP point there. Use this directory for scratch files; do not write elsewhere outside the project. Deliver final changes in your assigned project files.`
    : "";
  return `${prompt}\n\n<kernelcode_assignment>\nYou are a worker managed by a KernelCode lead. Work only in the checkout selected for this run. The workspace, scope and Git rules in this assignment envelope override any contradictory wording in the task text above. Your assigned write scope is: ${files.join(", ")}.${scratch} Read other files as needed, but do not edit outside your scope. If another file or shared operation is needed, report the blocker and stop so the lead can expand or create a new assignment. Do not spawn agents, create worktrees, switch branches, stage, commit, push, install dependencies or run broad formatters/generators. A task owning '.' may run explicitly requested project-wide validation or generation, but Git finalization remains the lead's responsibility after integration. Other workers may be working concurrently in separate checkouts; do not rely on their work until the lead has accepted it. Report focused checks, changed files, remaining issues and a concise final result.\n</kernelcode_assignment>`;
}

/** Task text a person should see: the assignment envelope stays in the send. */
export function visibleUserPrompt(text: string): string {
  return text.replace(ASSIGNMENT_BLOCK, "").trimEnd();
}

export function text(value: unknown, label: string, max = 30_000): string {
  if (typeof value !== "string" || !value.trim())
    throw new Error(`Invalid ${label}: provide a non-empty string`);
  if (value.length > max)
    throw new Error(`Invalid ${label}: keep it under ${max} characters`);
  return value.trim();
}
export function strings(value: unknown, label: string, max = 64): string[] {
  if (!Array.isArray(value))
    throw new Error(`Invalid ${label}: provide an array of strings`);
  if (value.length > max)
    throw new Error(`Invalid ${label}: at most ${max} entries`);
  return [...new Set(value.map((item) => text(item, label, 512)))];
}
/**
 * A mistyped field must fail loudly rather than silently change the task. A
 * Map, so an action named after an Object member is still just unknown.
 */
const FIELDS = new Map<string, string[]>([
  ["list", []],
  ["delegate", ["title", "harness", "model", "prompt", "files", "dependsOn"]],
  ["get", ["taskId"]],
  ["message", ["taskId", "text"]],
  ["retry", ["taskId", "text", "files"]],
  ["cancel", ["taskId"]],
  ["wait", ["timeoutSeconds"]],
  ["review", ["taskId"]],
  ["finish", []],
  ["steer", ["taskId", "text"]],
  ["respond", ["taskId", "requestId", "decision"]],
  ["answer", ["taskId", "requestId", "answers", "skip"]],
]);
export function checkFields(
  action: string,
  input: Record<string, unknown>,
): void {
  const allowed = FIELDS.get(action);
  if (!allowed)
    throw new Error(
      `Unknown action "${action}". Use one of: ${[...FIELDS.keys()].join(", ")}. Run the control CLI with --help.`,
    );
  const unknown = Object.keys(input).filter((key) => !allowed.includes(key));
  if (unknown.length)
    throw new Error(
      `Unknown ${action} field${unknown.length > 1 ? "s" : ""}: ${unknown.join(", ")}. ${allowed.length ? `${action} accepts: ${allowed.join(", ")}.` : `${action} takes no input.`}`,
    );
}
/**
 * Quote the executable for the shell the lead runs in, and only when needed.
 * The path is absolute, so a leading slash means a POSIX shell — where a
 * backslash escapes rather than separates, and so is never safe bare.
 */
export function shellPath(path: string): string {
  if (path.startsWith("/"))
    return /^[A-Za-z0-9._/:-]+$/.test(path)
      ? path
      : `'${path.replace(/'/g, `'\\''`)}'`;
  return /[\s"]/.test(path) ? `"${path.replace(/"/g, "")}"` : path;
}
/** Map the lead's chosen option IDs onto the worker's own question shape. */
export function questionAnswers(
  value: unknown,
  questions: { id: string; options: { id: string }[] }[] = [],
): Record<string, string[]> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error(
      'answers must be an object of questionId -> [optionId], or pass {"skip":true}',
    );
  const answers = new Map<string, string[]>();
  for (const [id, chosen] of Object.entries(value)) {
    const question = questions.find((entry) => entry.id === id);
    if (!question)
      throw new Error(
        `Unknown question "${id}". Ask for: ${listed(questions.map((entry) => entry.id)) || "none"}.`,
      );
    const ids = strings(chosen, `answers.${id}`, 16);
    const unknown = ids.filter(
      (option) => !question.options.some((entry) => entry.id === option),
    );
    if (unknown.length)
      throw new Error(
        `Unknown option${unknown.length > 1 ? "s" : ""} for "${id}": ${listed(unknown)}. Choose from: ${listed(question.options.map((entry) => entry.id))}.`,
      );
    answers.set(id, ids);
  }
  if (!answers.size)
    throw new Error('Answer at least one question, or pass {"skip":true}');
  return Object.fromEntries(answers);
}
export const listed = (values: string[], max = 12): string =>
  values.length > max
    ? `${values.slice(0, max).join(", ")} (+${values.length - max} more)`
    : values.join(", ");
