import { normalizeOrchestrationRun } from "./orchestrationState";
import { orchestrationCheckoutCwd } from "./orchestrationState";
import type { OrchestrationRun } from "./orchestrationState";
import type { Session } from "../../sessions/model/session";
import {
  activeTask,
  messageOf,
  recoveryTurn,
  sameCheckout,
  tr,
} from "./orchestrationPrompt";
import { logError } from "../../../shared/lib/log";
import type { OrchestrationRuntime } from "./orchestrationRuntime";

export function resumeBlocker(
  runtime: OrchestrationRuntime,
  leadId: string,
  checkoutCwd?: string,
): Session | undefined {
  const lead = runtime.host?.session(leadId);
  if (!lead) return undefined;
  const current = runtime.run(leadId);
  const cwd =
    checkoutCwd ??
    (current
      ? orchestrationCheckoutCwd(current)
      : (lead.worktreeCwd ?? lead.cwd));
  return runtime.host
    ?.sessions()
    .find(
      (session) =>
        session.id !== leadId &&
        session.busy &&
        sameCheckout(session.worktreeCwd ?? session.cwd, cwd),
    );
}

export function submissionError(
  runtime: OrchestrationRuntime,
  id: string,
  managed = false,
): string | null {
  if (managed) return null;
  const session = runtime.host?.session(id);
  if (!session) return null;
  const own = runtime.forSession(id);
  if (
    own &&
    own.leadId !== id &&
    (own.status === "active" || own.tasks.some(activeTask))
  )
    return tr("orch.managed_worker");
  const other = runtime.runs.find(
    (run) =>
      (run.status === "active" || run.tasks.some(activeTask)) &&
      run.leadId !== id &&
      sameCheckout(
        orchestrationCheckoutCwd(run),
        session.worktreeCwd ?? session.cwd,
      ),
  );
  if (other) return tr("orch.checkout_orchestrated");
  if (own?.status === "paused") return tr("orch.paused_send_turn");
  if (
    own?.status === "active" &&
    !sameCheckout(
      orchestrationCheckoutCwd(own),
      session.worktreeCwd ?? session.cwd,
    )
  )
    return tr("orch.return_lead");
  return null;
}

export async function cancelTask(
  runtime: OrchestrationRuntime,
  leadId: string,
  taskId: string,
) {
  const task = runtime.run(leadId)?.tasks.find((entry) => entry.id === taskId);
  if (!task || task.status === "cancelled") return;
  const dispatchId = task.activeDispatchId;
  if (activeTask(task)) {
    await runtime.patchTask(leadId, taskId, {
      status: "cancelling",
    });
    await runtime.host!.stop(task.sessionId);
  }
  const run = runtime.run(leadId);
  if (!run) return;
  await runtime.commit({
    ...run,
    tasks: run.tasks.map((entry) =>
      entry.id === taskId
        ? {
            ...entry,
            status: "cancelled",
            accepted: false,
            delivered: false,
            activeDispatchId: undefined,
            recoveryPrompt: undefined,
            ...(dispatchId ? { lastDispatchId: dispatchId } : {}),
          }
        : entry,
    ),
    dispatches: (run.dispatches ?? []).map((dispatch) =>
      dispatch.id === dispatchId
        ? {
            ...dispatch,
            state: "cancelled",
            stage: "settled",
            updatedAt: Date.now(),
          }
        : dispatch,
    ),
  });
  if (dispatchId) runtime.writeChecks.delete(dispatchId);
  await runtime.cleanupUnchangedWorker(leadId, taskId);
  runtime.requestPump();
}

export async function interruptTask(
  runtime: OrchestrationRuntime,
  leadId: string,
  taskId: string,
  reason: string,
) {
  const task = runtime.run(leadId)?.tasks.find((entry) => entry.id === taskId);
  if (!task || task.status !== "running") return;
  const dispatchId = task.activeDispatchId;
  await runtime.patchTask(leadId, taskId, {
    status: "cancelling",
    error: reason,
  });
  await runtime.host!.stop(task.sessionId);
  const run = runtime.run(leadId);
  if (!run) return;
  await runtime.commit({
    ...run,
    tasks: run.tasks.map((entry) =>
      entry.id === taskId
        ? {
            ...entry,
            status: "interrupted",
            accepted: false,
            delivered: true,
            activeDispatchId: undefined,
            error: reason,
            recoveryPrompt: recoveryTurn(reason),
            ...(dispatchId ? { lastDispatchId: dispatchId } : {}),
          }
        : entry,
    ),
    dispatches: (run.dispatches ?? []).map((dispatch) =>
      dispatch.id === dispatchId
        ? {
            ...dispatch,
            state: "interrupted",
            stage: "settled",
            updatedAt: Date.now(),
            error: reason,
          }
        : dispatch,
    ),
  });
  if (dispatchId) runtime.writeChecks.delete(dispatchId);
}

export async function blockTask(
  runtime: OrchestrationRuntime,
  leadId: string,
  taskId: string,
  reason: string,
) {
  const task = runtime.run(leadId)?.tasks.find((entry) => entry.id === taskId);
  if (!task || task.status !== "running") return;
  const dispatchId = task.activeDispatchId;
  await runtime.patchTask(leadId, taskId, {
    status: "cancelling",
    error: reason,
  });
  await runtime.host!.stop(task.sessionId);
  const run = runtime.run(leadId);
  if (!run) return;
  await runtime.commit({
    ...run,
    tasks: run.tasks.map((entry) =>
      entry.id === taskId
        ? {
            ...entry,
            status: "blocked",
            accepted: false,
            delivered: false,
            activeDispatchId: undefined,
            error: reason,
            recoveryPrompt: undefined,
            ...(dispatchId ? { lastDispatchId: dispatchId } : {}),
          }
        : entry,
    ),
    dispatches: (run.dispatches ?? []).map((dispatch) =>
      dispatch.id === dispatchId
        ? {
            ...dispatch,
            state: "blocked",
            stage: "settled",
            updatedAt: Date.now(),
            error: reason,
          }
        : dispatch,
    ),
  });
  if (dispatchId) runtime.writeChecks.delete(dispatchId);
  runtime.requestPump();
  runtime.requestSync();
}

/**
 * A paused run has no supervisor, so its agents stop with it. Leaving them
 * editing with nobody reviewing is how a run quietly diverges from what the
 * user approved. Their worktrees are retained. Queued work is left alone: `pump`
 * will not dispatch while paused, so it resumes intact.
 */
export async function pause(
  runtime: OrchestrationRuntime,
  leadId: string,
  error: string,
  patch?: (run: OrchestrationRun) => OrchestrationRun,
) {
  const run = runtime.run(leadId);
  if (!run || run.status !== "active") return;
  await runtime.commit({
    ...(patch ? patch(run) : run),
    status: "paused",
    error,
    lastPauseReason: error,
  });
  // Serialize state transitions: parallel commits here can resurrect an
  // already-stopped worker from an older snapshot.
  for (const task of runtime
    .run(leadId)!
    .tasks.filter((entry) => entry.status === "running"))
    await interruptTask(runtime, leadId, task.id, error);
}

export async function stopRun(runtime: OrchestrationRuntime, leadId: string) {
  const run = runtime.run(leadId);
  if (!run) return;
  let saveError: unknown;
  await runtime
    .commit({ ...run, status: "stopped" })
    .catch((error: unknown) => {
      saveError = error;
    });
  await Promise.all(
    [leadId, ...run.tasks.filter(activeTask).map((task) => task.sessionId)].map(
      (id) => runtime.host?.stop(id),
    ),
  );
  const latest = runtime.run(leadId)!;
  const stopped: OrchestrationRun = {
    ...latest,
    status: "stopped",
    tasks: latest.tasks.map((task) =>
      activeTask(task) || task.status === "queued"
        ? {
            ...task,
            status: "cancelled",
            accepted: false,
            delivered: true,
            activeDispatchId: undefined,
            ...(task.activeDispatchId
              ? { lastDispatchId: task.activeDispatchId }
              : {}),
          }
        : task,
    ),
    dispatches: (latest.dispatches ?? []).map((dispatch) =>
      latest.tasks.some(
        (task) => task.activeDispatchId === dispatch.id && activeTask(task),
      )
        ? {
            ...dispatch,
            state: "cancelled",
            stage: "settled",
            updatedAt: Date.now(),
          }
        : dispatch,
    ),
  };
  for (const task of latest.tasks) {
    if (task.activeDispatchId)
      runtime.writeChecks.delete(task.activeDispatchId);
  }
  await runtime.commit(stopped).catch((error: unknown) => {
    saveError = error;
  });
  if (!saveError) {
    for (const task of stopped.tasks.filter((entry) => !entry.accepted))
      await runtime.cleanupUnchangedWorker(leadId, task.id);
  }
  const afterCleanup = runtime.run(leadId) ?? stopped;
  runtime.runs = runtime.runs.map((entry) =>
    entry.leadId === leadId
      ? {
          ...afterCleanup,
          error: saveError
            ? tr("orch.run_stopped_save", { error: messageOf(saveError) })
            : afterCleanup.error,
        }
      : entry,
  );
  runtime.emit();
  await runtime.store.disable(leadId);
}

export function stopForSession(
  runtime: OrchestrationRuntime,
  id: string,
): Promise<void> | null {
  const run = runtime.forSession(id);
  if (
    !run ||
    (run.status !== "active" &&
      run.status !== "paused" &&
      !run.tasks.some(activeTask))
  )
    return null;
  if (run.leadId === id) return stopRun(runtime, id);
  const task = run.tasks.find((entry) => entry.sessionId === id)!;
  return cancelTask(runtime, run.leadId, task.id);
}

/** Drain control writes before the database removes a lead or one of its workers. */
export function deleteSession(
  runtime: OrchestrationRuntime,
  id: string,
  remove: () => Promise<void>,
): Promise<void> {
  const result = runtime.actions
    .catch(() => undefined)
    .then(async () => {
      const run = runtime.forSession(id);
      if (
        run &&
        (run.status === "active" ||
          run.status === "paused" ||
          run.tasks.some(activeTask))
      ) {
        await stopRun(runtime, run.leadId);
      }
      await runtime.saves.catch(() => undefined);
      await remove();
      runtime.deleted.add(id);
      if (!run) return;
      runtime.runs = runtime.runs.filter(
        (entry) => entry.leadId !== run.leadId,
      );
      runtime.persisted.delete(run.leadId);
      runtime.blocked.delete(run.leadId);
      runtime.announced.delete(run.leadId);
      runtime.emit();
      if (run.leadId !== id) {
        // Read the transaction's pruned graph; never save the pre-delete snapshot.
        const updated = await runtime.store.load(run.leadId).catch((error) => {
          logError("Could not reload orchestration after deletion", error);
          runtime.loaded.delete(run.leadId);
          return null;
        });
        if (updated) {
          const normalized = normalizeOrchestrationRun(updated);
          runtime.runs = [...runtime.runs, normalized];
          runtime.persisted.set(run.leadId, normalized);
          runtime.emit();
        }
      }
    });
  runtime.actions = result.catch(() => undefined);
  return result;
}
