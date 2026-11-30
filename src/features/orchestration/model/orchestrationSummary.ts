import type { OrchestrationRun, TaskStatus } from "./orchestration";
import { sessionNeedsInput, type HarnessId, type Session } from "../../sessions/model/session";
import { t as translate, type Translate } from "../../../shared/lib/locale";
const enTranslate: Translate = (key, vars) => translate("en", key, vars);

/** Small history projection; never includes prompts, results or credentials. */
export type OrchestrationSummary = {
  status: OrchestrationRun["status"];
  live?: boolean;
  tasks: {
    sessionId: string;
    title: string;
    harness: HarnessId;
    model: string;
    status: TaskStatus;
    needsInput?: boolean;
  }[];
};

export function summarizeOrchestration(
  run: OrchestrationRun,
  sessions: readonly Session[],
): OrchestrationSummary {
  const byId = new Map(sessions.map((session) => [session.id, session]));
  return {
    status: run.status,
    live: true,
    tasks: run.tasks.map(({ sessionId, title, harness, model, status }) => {
      const session = byId.get(sessionId);
      return {
        sessionId,
        title,
        harness,
        model,
        status,
        needsInput: session ? sessionNeedsInput(session) : false,
      };
    }),
  };
}

export function orchestrationTaskLabel(
  task: OrchestrationSummary["tasks"][number],
  summary: OrchestrationSummary,
  tr: Translate = enTranslate,
): string {
  if (task.needsInput) return tr("orch.status.needs_input");
  if (
    !summary.live &&
    ["running", "cancelling", "queued"].includes(task.status)
  )
    return tr("orch.status.saved");
  if (summary.status === "paused" && task.status === "queued")
    return tr("orch.status.paused");
  return tr(
    ({
      queued: "orch.status.queued",
      running: "orch.status.working",
      cancelling: "orch.status.stopping",
      completed: "orch.status.done",
      failed: "orch.status.failed",
      blocked: "orch.status.needs_review",
      interrupted: "orch.status.interrupted",
      cancelled: "orch.status.cancelled",
    } as const)[task.status],
  );
}
