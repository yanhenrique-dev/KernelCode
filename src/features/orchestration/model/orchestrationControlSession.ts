import { text } from "./orchestrationPrompt";
import type { OrchestrationRun, OrchestrationTask } from "./orchestrationState";
import type { OrchestrationRuntime } from "./orchestrationRuntime";

/** Shared state and mutations for one queued control request. */
export type ControlSession = {
  runtime: OrchestrationRuntime;
  /** Snapshot the action handler started with; mutations read the live run. */
  run: OrchestrationRun;
  input: Record<string, unknown>;
  record: (next: OrchestrationRun, result: unknown) => Promise<unknown>;
  currentRun: () => OrchestrationRun;
  changeTask: (
    id: string,
    patch: Partial<OrchestrationTask>,
    result: unknown,
  ) => Promise<unknown>;
  task: () => OrchestrationTask;
};

export function controlSession(
  runtime: OrchestrationRuntime,
  run: OrchestrationRun,
  input: Record<string, unknown>,
  requestId: string,
  signature: string,
): ControlSession {
  const currentRun = () => runtime.run(run.leadId)!;
  // Persist the mutation and its retry receipt together, before dispatch.
  const record = async (next: OrchestrationRun, result: unknown) => {
    await runtime.commit({
      ...next,
      requests: { ...next.requests, [requestId]: { signature, result } },
    });
    return result;
  };
  const changeTask = (
    id: string,
    patch: Partial<OrchestrationTask>,
    result: unknown,
  ) => {
    const current = currentRun();
    return record(
      {
        ...current,
        tasks: current.tasks.map((entry) =>
          entry.id === id ? { ...entry, ...patch } : entry,
        ),
      },
      result,
    );
  };
  const task = () => {
    const id = text(input.taskId, "taskId", 128);
    const found = currentRun().tasks.find((entry) => entry.id === id);
    if (!found)
      throw new Error(
        "Task does not belong to this run. Use a taskId returned by delegate or list.",
      );
    return found;
  };
  return { runtime, run, input, record, currentRun, changeTask, task };
}
