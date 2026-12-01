import { activeTask } from "./orchestrationPrompt";
import type { OrchestrationRuntime } from "./orchestrationRuntime";
import type { ControlSession } from "./orchestrationControlSession";

export function listControl(session: ControlSession): unknown {
  const { runtime, run } = session;
  return {
    run: runtime.view(run),
    harnesses: runtime
      .host!.choices()
      .filter((choice) => run.allowedHarnesses.includes(choice.harness))
      .map((choice) => ({
        ...choice,
        models: choice.models.filter(
          (model) =>
            !run.allowedModels ||
            run.allowedModels.some(
              (allowed) =>
                allowed.harness === choice.harness &&
                allowed.model === model.id,
            ),
        ),
      })),
  };
}

export function getControl(session: ControlSession): unknown {
  const { runtime, run } = session;
  // The fields list reports, plus this task's own prompt.
  const target = session.task();
  return {
    ...target,
    runStatus: run.status,
    recovery: run.status === "active" ? undefined : runtime.inactiveReason(run),
    scopes: undefined,
    waitingFor: runtime.waitingFor(runtime.run(run.leadId)!, target),
    needsInput: runtime.pendingInput(target),
  };
}

export async function waitControl(
  runtime: OrchestrationRuntime,
  leadId: string,
  input: Record<string, unknown>,
) {
  const run = runtime.run(leadId);
  if (!run) throw new Error("No orchestration run was found for this lead");
  const seconds = input.timeoutSeconds ?? 20;
  if (
    typeof seconds !== "number" ||
    !Number.isFinite(seconds) ||
    seconds < 0 ||
    seconds > 25
  )
    throw new Error("timeoutSeconds must be 0 to 25");
  // A worker blocking on the lead changes no run state, so watch for that
  // separately; otherwise the lead sleeps while an agent waits on it.
  const blocked = runtime.blocked.get(leadId);
  // Input that arrived before `wait` is already actionable. Only long-poll
  // while every running worker can still make progress without the lead.
  if (
    run.status === "active" &&
    runtime.blockedKeys(run).length === 0 &&
    (run.tasks.some(activeTask) ||
      run.tasks.some((task) => task.status === "queued"))
  ) {
    await new Promise<void>((resolve) => {
      const finish = () => {
        clearTimeout(timer);
        unsubscribe();
        resolve();
      };
      const unsubscribe = runtime.subscribe(() => {
        if (
          runtime.run(leadId) !== run ||
          runtime.blocked.get(leadId) !== blocked
        )
          finish();
      });
      const timer = setTimeout(finish, seconds * 1000);
    });
  }
  return runtime.view(runtime.run(leadId)!);
}
