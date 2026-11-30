import type { HarnessEvent } from "../../../integrations/harness/core/types";
import type { OrchestrationDispatch } from "./orchestrationState";
import {
  orchestrationCheckoutCwd,
  orchestrationWorkspace,
} from "./orchestrationState";
import {
  activeTask,
  messageOf,
  orchestrationPathKey,
  scopeContains,
  scopesOverlap,
  tr,
  workerTurnPrompt,
  type ControlOutcome,
} from "./orchestrationPrompt";
import { logError } from "../../../shared/lib/log";
import type { OrchestrationRuntime } from "./orchestrationRuntime";
import { blockTask, stopRun } from "./orchestrationLifecycle";
import { syncOrchestrator } from "./orchestrationSync";

export async function pump(runtime: OrchestrationRuntime) {
  if (runtime.pumping) {
    runtime.pumpAgain = true;
    return;
  }
  if (!runtime.host) return;
  runtime.pumping = true;
  try {
    for (const initial of runtime.runs) {
      const initialRun = runtime.run(initial.leadId);
      if (!initialRun || initialRun.status !== "active") continue;
      for (const initialTask of initialRun.tasks) {
        const run = runtime.run(initial.leadId);
        if (
          !run ||
          run.status !== "active" ||
          run.tasks.filter(activeTask).length >= run.maxWorkers
        )
          break;
        const task = run.tasks.find((entry) => entry.id === initialTask.id);
        if (
          !task ||
          task.status !== "queued" ||
          task.dependsOn.some(
            (id) => !run.tasks.find((entry) => entry.id === id)?.accepted,
          )
        )
          continue;
        if (
          run.tasks.some(
            (entry) =>
              activeTask(entry) && scopesOverlap(entry.scopes, task.scopes),
          )
        )
          continue;
        if (!runtime.host.session(run.leadId)) {
          await stopRun(runtime, run.leadId);
          break;
        }
        const dispatchId = crypto.randomUUID();
        const now = Date.now();
        const dispatch: OrchestrationDispatch = {
          id: dispatchId,
          taskId: task.id,
          sessionId: task.sessionId,
          workspace: orchestrationWorkspace(run),
          state: "starting",
          stage: "accepted",
          startedAt: now,
          updatedAt: now,
        };
        // Persist authority before any external worker/resource operation.
        await runtime.commit({
          ...run,
          tasks: run.tasks.map((entry) =>
            entry.id === task.id
              ? {
                  ...entry,
                  status: "running",
                  activeDispatchId: dispatchId,
                  acceptedDispatchId: undefined,
                }
              : entry,
          ),
          dispatches: [...(run.dispatches ?? []), dispatch],
        });
        runtime.writeChecks.set(dispatchId, new Set());
        try {
          if (
            !runtime.host
              .choices()
              .some(
                (choice) =>
                  choice.harness === task.harness &&
                  choice.models.some((model) => model.id === task.model),
              )
          )
            throw new Error(tr("orch.assigned_model_gone"));
          const activeRun = runtime.run(run.leadId)!;
          const activeTask = activeRun.tasks.find(
            (entry) => entry.id === task.id,
          )!;
          const prepared = await runtime.host.createWorker(
            activeRun,
            activeTask,
          );
          if (
            runtime.run(run.leadId)?.status !== "active" ||
            runtime.run(run.leadId)?.tasks.find((entry) => entry.id === task.id)
              ?.status !== "running"
          )
            continue;
          const preparedRun = runtime.run(run.leadId)!;
          const writeScopes = await runtime.store.scopes(
            prepared.workspace.checkoutCwd,
            task.files,
          );
          await runtime.commit({
            ...preparedRun,
            tasks: preparedRun.tasks.map((entry) =>
              entry.id === task.id
                ? {
                    ...entry,
                    workspace: prepared.workspace,
                    scratchDir: prepared.scratchDir,
                    writeScopes,
                  }
                : entry,
            ),
            dispatches: (preparedRun.dispatches ?? []).map((entry) =>
              entry.id === dispatchId
                ? {
                    ...entry,
                    workspace: prepared.workspace,
                    stage: "session_prepared",
                    updatedAt: Date.now(),
                  }
                : entry,
            ),
          });
          if (
            runtime.run(run.leadId)?.status !== "active" ||
            runtime.run(run.leadId)?.tasks.find((entry) => entry.id === task.id)
              ?.status !== "running"
          )
            continue;
          const prompt = workerTurnPrompt(
            task.recoveryPrompt ?? task.prompt,
            task.files,
            prepared.scratchDir,
          );
          runtime.host.submit(task.sessionId, prompt, (outcome) => {
            void settle(
              runtime,
              run.leadId,
              task.id,
              outcome,
              dispatchId,
            ).catch(logError);
          });
          if (
            runtime.run(run.leadId)?.tasks.find((entry) => entry.id === task.id)
              ?.activeDispatchId === dispatchId
          )
            await runtime.patchDispatch(run.leadId, dispatchId, {
              state: "running",
              stage: "turn_submitted",
            });
        } catch (error) {
          await settle(
            runtime,
            run.leadId,
            task.id,
            {
              status: "failed",
              text: "",
              error: messageOf(error),
            },
            dispatchId,
          );
        }
      }
    }
  } catch (error) {
    logError("Orchestration dispatch failed", error);
  } finally {
    runtime.pumping = false;
    if (runtime.pumpAgain) {
      runtime.pumpAgain = false;
      void pump(runtime);
    }
  }
}
async function settle(
  runtime: OrchestrationRuntime,
  leadId: string,
  taskId: string,
  outcome: ControlOutcome,
  dispatchId: string,
) {
  let task = runtime.run(leadId)?.tasks.find((entry) => entry.id === taskId);
  if (!task || task.activeDispatchId !== dispatchId) return;
  if (task?.status === "cancelling") {
    if (outcome.text)
      await runtime.patchTask(leadId, taskId, {
        result: outcome.text.slice(-20_000),
      });
    return;
  }
  if (task.status !== "running") return;
  // A fast final response must not make an unchecked write reviewable.
  await Promise.all(runtime.writeChecks.get(dispatchId) ?? []);
  task = runtime.run(leadId)?.tasks.find((entry) => entry.id === taskId);
  if (
    !task ||
    task.status !== "running" ||
    task.activeDispatchId !== dispatchId
  )
    return;
  runtime.writeChecks.delete(dispatchId);
  const run = runtime.run(leadId)!;
  await runtime.commit({
    ...run,
    tasks: run.tasks.map((entry) =>
      entry.id === taskId
        ? {
            ...entry,
            status: outcome.status,
            result: outcome.text.slice(-20_000),
            error: outcome.error,
            recoveryPrompt: undefined,
            delivered: false,
            accepted: false,
            activeDispatchId: undefined,
            lastDispatchId: dispatchId,
          }
        : entry,
    ),
    dispatches: (run.dispatches ?? []).map((dispatch) =>
      dispatch.id === dispatchId
        ? {
            ...dispatch,
            state: outcome.status,
            stage: "settled",
            updatedAt: Date.now(),
            result: outcome.text.slice(-20_000),
            error: outcome.error,
          }
        : dispatch,
    ),
  });
  if (outcome.status === "failed")
    await runtime.cleanupUnchangedWorker(leadId, taskId);
  void pump(runtime);
  syncOrchestrator(runtime);
}

export function observe(
  runtime: OrchestrationRuntime,
  id: string,
  event: HarnessEvent,
) {
  if (event.type !== "tool.started" && event.type !== "tool.updated") return;
  const run = runtime.forSession(id);
  const task = run?.tasks.find(
    (entry) => entry.sessionId === id && entry.status === "running",
  );
  if (
    !run ||
    run.status !== "active" ||
    !task ||
    event.preview?.kind !== "write" ||
    ["failed", "error", "cancelled"].includes(event.status ?? "")
  )
    return;
  const paths = event.paths ?? (event.preview.path ? [event.preview.path] : []);
  const dispatchId = task.activeDispatchId;
  if (!dispatchId) return;
  const stillRunning = () =>
    runtime.run(run.leadId)?.status === "active" &&
    runtime
      .run(run.leadId)
      ?.tasks.some(
        (entry) =>
          entry.id === task.id &&
          entry.status === "running" &&
          entry.activeDispatchId === dispatchId,
      );
  const checks = runtime.writeChecks.get(dispatchId);
  const check = (async () => {
    for (const path of paths) {
      const absolute = /^(?:[\\/]|[a-z]:[\\/])/i.test(path)
        ? path
        : `${task.workspace?.checkoutCwd ?? orchestrationCheckoutCwd(run)}/${path}`;
      let resolved: string;
      try {
        resolved = await runtime.store.resolvePath(absolute);
      } catch (error) {
        if (stillRunning())
          await blockTask(
            runtime,
            run.leadId,
            task.id,
            tr("orch.block_write_check", {
              title: task.title,
              path,
              error: messageOf(error),
            }),
          );
        return;
      }
      if (!stillRunning()) return;
      const normalized = orchestrationPathKey(resolved);
      if (
        [
          ...(task.writeScopes ?? task.scopes),
          ...(task.scratchDir ? [task.scratchDir] : []),
        ].some((scope) =>
          scopeContains(orchestrationPathKey(scope), normalized),
        )
      )
        continue;
      await blockTask(
        runtime,
        run.leadId,
        task.id,
        `${task.title} reported a write outside its assignment: ${path}. Only this worker was stopped and its checkout was retained; other independent work continues. Inspect the reported path. Retry with corrected project-relative files only if the write is genuinely required, otherwise send a correction within the existing scope or cancel the task.`,
      );
      return;
    }
  })().catch(logError);
  checks?.add(check);
  void check.finally(() => checks?.delete(check));
}
