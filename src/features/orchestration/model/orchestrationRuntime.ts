import type {
  OrchestrationDispatch,
  OrchestrationRun,
  OrchestrationTask,
} from "./orchestrationState";
import { normalizeOrchestrationRun } from "./orchestrationState";
import { activeTask, messageOf, recoveryTurn, tr } from "./orchestrationPrompt";
import type { OrchestrationHost } from "./orchestrationPrompt";
import { inactiveReasonText, waitingForTask } from "./orchestrationPolicy";
import { pendingApprovalForSession } from "../../notifications/model/approvalToast";
import {
  orchestrationStorage as storage,
  type OrchestrationStorage,
} from "../data/orchestrationStorage";

/**
 * Mutable orchestration state plus the few primitives every module needs.
 * Keeping it in one place leaves `Orchestrator` as a public facade and makes
 * the behavior-preserving extraction mechanical: each module receives this
 * object instead of a `this` with private fields.
 */
export class OrchestrationRuntime {
  runs: OrchestrationRun[] = [];
  listeners = new Set<() => void>();
  loaded = new Set<string>();
  deleted = new Set<string>();
  persisted = new Map<string, OrchestrationRun>();
  saves: Promise<void> = Promise.resolve();
  actions: Promise<void> = Promise.resolve();
  pumping = false;
  starting = new Set<string>();
  pumpAgain = false;
  waking = new Set<string>();
  blocked = new Map<string, string>();
  announced = new Map<string, Set<string>>();
  /** Async write checks are isolated per dispatch, including retries. */
  writeChecks = new Map<string, Set<Promise<void>>>();
  inflight = new Map<
    string,
    { signature: string; promise: Promise<unknown> }
  >();
  host: OrchestrationHost | null = null;
  /** Set by the facade so lifecycle code can request a dispatch pass. */
  pumpHook: (() => void) | null = null;
  /** Set by the facade so lifecycle code can request a synchronization pass. */
  syncHook: (() => void) | null = null;

  constructor(readonly store: OrchestrationStorage = storage) {}

  bind(host: OrchestrationHost) {
    this.host = host;
  }

  subscribe(listener: () => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  snapshot() {
    return this.runs;
  }

  run(id: string) {
    return this.runs.find((run) => run.leadId === id);
  }

  forSession(id: string) {
    return this.runs.find(
      (run) =>
        run.leadId === id || run.tasks.some((task) => task.sessionId === id),
    );
  }

  requestPump() {
    this.pumpHook?.();
  }

  requestSync() {
    this.syncHook?.();
  }

  emit() {
    for (const listener of this.listeners) listener();
  }

  async commit(run: OrchestrationRun) {
    run = normalizeOrchestrationRun(run);
    this.runs = [
      ...this.runs.filter((entry) => entry.leadId !== run.leadId),
      run,
    ];
    this.emit();
    const saved = this.saves
      .catch(() => undefined)
      .then(async () => {
        await this.store.save(run);
        this.persisted.set(run.leadId, run);
      });
    this.saves = saved;
    try {
      await saved;
    } catch (error) {
      const current = this.run(run.leadId)!;
      const running = current.tasks.filter(activeTask);
      this.runs = this.runs.map((entry) =>
        entry.leadId === run.leadId
          ? {
              ...entry,
              status: "paused",
              error: tr("orch.error_save", { error: messageOf(error) }),
              tasks: entry.tasks.map((task) =>
                activeTask(task) ? { ...task, status: "cancelling" } : task,
              ),
            }
          : entry,
      );
      this.emit();
      // Keep the checkout reserved until processes have stopped, even if the
      // database is unavailable. Resume sends a recovery turn into the same
      // retained checkout instead of pretending the interrupted turn finished.
      await Promise.allSettled(
        [run.leadId, ...running.map((task) => task.sessionId)].map(
          async (id) => {
            await this.host?.stop(id);
            const latest = this.run(run.leadId)!;
            const stoppedTask = latest.tasks.find(
              (task) => task.sessionId === id && activeTask(task),
            );
            this.runs = this.runs.map((entry) =>
              entry.leadId === run.leadId
                ? {
                    ...latest,
                    tasks: latest.tasks.map((task) =>
                      task.sessionId === id && activeTask(task)
                        ? {
                            ...task,
                            status: "interrupted",
                            accepted: false,
                            delivered: true,
                            activeDispatchId: undefined,
                            ...(task.activeDispatchId
                              ? { lastDispatchId: task.activeDispatchId }
                              : {}),
                            error: tr("orch.error_saved"),
                            recoveryPrompt: recoveryTurn(
                              "run history could not be saved",
                            ),
                          }
                        : task,
                    ),
                    dispatches: (latest.dispatches ?? []).map((dispatch) =>
                      dispatch.id === stoppedTask?.activeDispatchId
                        ? {
                            ...dispatch,
                            state: "interrupted",
                            stage: "settled",
                            updatedAt: Date.now(),
                            error: tr("orch.error_saved"),
                          }
                        : dispatch,
                    ),
                  }
                : entry,
            );
            this.emit();
          },
        ),
      );
      throw error;
    }
  }

  async patchTask(
    leadId: string,
    id: string,
    patch: Partial<OrchestrationTask>,
  ) {
    const run = this.run(leadId);
    if (run)
      await this.commit({
        ...run,
        tasks: run.tasks.map((task) =>
          task.id === id ? { ...task, ...patch } : task,
        ),
      });
  }

  async patchDispatch(
    leadId: string,
    dispatchId: string,
    patch: Partial<OrchestrationDispatch>,
  ) {
    const run = this.run(leadId);
    if (run)
      await this.commit({
        ...run,
        dispatches: (run.dispatches ?? []).map((dispatch) =>
          dispatch.id === dispatchId
            ? { ...dispatch, ...patch, updatedAt: Date.now() }
            : dispatch,
        ),
      });
  }

  async cleanupUnchangedWorker(
    leadId: string,
    taskId: string,
  ): Promise<boolean> {
    const run = this.run(leadId);
    const task = run?.tasks.find((entry) => entry.id === taskId);
    if (!run || !task || task.workspacePolicy === "shared" || !task.workspace)
      return true;
    try {
      const cleaned = await this.host?.cleanupWorker(run, task, true);
      if (!cleaned) return false;
      const current = this.run(leadId);
      if (!current) return false;
      await this.commit({
        ...current,
        tasks: current.tasks.map((entry) =>
          entry.id === taskId ? { ...entry, workspace: undefined } : entry,
        ),
        dispatches: (current.dispatches ?? []).map((dispatch) =>
          dispatch.id === task.lastDispatchId
            ? {
                ...dispatch,
                stage: "cleaned",
                cleanupError: undefined,
                updatedAt: Date.now(),
              }
            : dispatch,
        ),
      });
      return true;
    } catch (error) {
      if (task.lastDispatchId)
        await this.patchDispatch(leadId, task.lastDispatchId, {
          cleanupError: messageOf(error),
        });
      return false;
    }
  }

  view(run: OrchestrationRun) {
    return {
      ...run,
      cli: undefined,
      requests: undefined,
      recovery: run.status === "active" ? undefined : this.inactiveReason(run),
      tasks: run.tasks.map((task) => ({
        ...task,
        prompt: undefined,
        scopes: undefined,
        waitingFor: this.waitingFor(run, task),
        needsInput: this.pendingInput(task),
      })),
    };
  }

  inactiveReason(run: OrchestrationRun): string {
    return inactiveReasonText(run);
  }

  pendingInput(task: OrchestrationTask) {
    const worker = this.host?.session(task.sessionId);
    const pending = worker && pendingApprovalForSession(worker);
    if (!pending) return undefined;
    return {
      kind: pending.kind,
      requestId: pending.requestId,
      label: pending.label,
      detail:
        pending.kind === "approval"
          ? (pending.block?.tool?.detail?.trim() ?? pending.block?.text)
          : undefined,
      questions: worker?.pendingQuestion?.questions,
    };
  }

  waitingFor(
    run: OrchestrationRun,
    task: OrchestrationTask,
  ): string | undefined {
    return waitingForTask(run, task);
  }

  /** `${taskId}:${requestId}` for every worker currently blocked on the lead. */
  blockedKeys(run: OrchestrationRun): string[] {
    return run.tasks.flatMap((task) => {
      const pending = this.pendingInput(task);
      return pending ? [`${task.id}:${pending.requestId}`] : [];
    });
  }
}
