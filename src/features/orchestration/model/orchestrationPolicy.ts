import { tr, activeTask, scopesOverlap } from "./orchestrationPrompt";
import type { OrchestrationRun, OrchestrationTask } from "./orchestrationState";

/** Why a queued task is still waiting, or undefined when it can be dispatched. */
export function waitingForTask(
  run: OrchestrationRun,
  task: OrchestrationTask,
): string | undefined {
  if (task.status !== "queued") return undefined;
  const dependency = run.tasks.find(
    (entry) => task.dependsOn.includes(entry.id) && !entry.accepted,
  );
  if (dependency) return tr("orch.wait_review", { title: dependency.title });
  const owner = run.tasks.find(
    (entry) => activeTask(entry) && scopesOverlap(entry.scopes, task.scopes),
  );
  if (owner) return tr("orch.wait_files", { title: owner.title });
  return tr("orch.wait_slot");
}

/** Why a non-active run cannot accept mutations. */
export function inactiveReasonText(run: OrchestrationRun): string {
  return run.status === "paused"
    ? `This run is paused. ${run.error ?? "Work was interrupted."} list, get and wait remain available for inspection. Do not retry mutations or keep polling: explain the pause and ask the user to click Resume in KernelCode. Resume will continue interrupted tasks from their retained worker checkouts; policy-blocked tasks remain stopped for an explicit retry or cancellation.`
    : `This run is ${run.status}. Inspect results with list or get; do not keep retrying commands for this run.`;
}
