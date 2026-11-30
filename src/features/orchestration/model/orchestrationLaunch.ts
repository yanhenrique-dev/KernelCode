import type { HarnessId } from "../../sessions/model/session";
import {
  validateOrchestrationSettings,
  validateProposedTasks,
  type OrchestrationChoice,
  type OrchestrationProposal,
} from "./orchestrationPlan";
import {
  normalizeOrchestrationRun,
  orchestrationCheckoutCwd,
  workspaceIdentity,
  type OrchestrationTask,
} from "./orchestrationState";
import {
  activeTask,
  recoveryTurn,
  sameCheckout,
  tr,
} from "./orchestrationPrompt";
import { logError } from "../../../shared/lib/log";
import type { OrchestrationRuntime } from "./orchestrationRuntime";
import { pause, resumeBlocker } from "./orchestrationLifecycle";
import { syncOrchestrator } from "./orchestrationSync";

export async function hydrate(runtime: OrchestrationRuntime, id: string) {
  if (runtime.loaded.has(id) || runtime.run(id)) return;
  runtime.loaded.add(id);
  try {
    const loaded = await runtime.store.load(id);
    if (!loaded || runtime.run(id) || runtime.deleted.has(id)) return;
    const run = normalizeOrchestrationRun(loaded);
    if (run.status === "active" || run.tasks.some(activeTask)) {
      await Promise.all(
        [id, ...run.tasks.filter(activeTask).map((task) => task.sessionId)].map(
          (sessionId) => runtime.host?.stop(sessionId),
        ),
      );
      await runtime.store.disable(id);
    }
    const interrupted = new Set(
      run.tasks
        .filter(activeTask)
        .map((task) => task.activeDispatchId)
        .filter((dispatchId): dispatchId is string => !!dispatchId),
    );
    await runtime.commit({
      ...run,
      status: run.status === "active" ? "paused" : run.status,
      tasks: run.tasks.map((task) =>
        activeTask(task)
          ? {
              ...task,
              status: "interrupted",
              activeDispatchId: undefined,
              ...(task.activeDispatchId
                ? { lastDispatchId: task.activeDispatchId }
                : {}),
              accepted: false,
              error: tr("orch.interrupted_after_exit"),
              recoveryPrompt: recoveryTurn(
                "KernelCode stopped while the worker was running",
              ),
              delivered: true,
            }
          : { ...task, delivered: task.accepted || task.status === "queued" },
      ),
      dispatches: (run.dispatches ?? []).map((dispatch) =>
        interrupted.has(dispatch.id)
          ? {
              ...dispatch,
              state: "interrupted",
              stage: "settled",
              updatedAt: Date.now(),
              error: tr("orch.interrupted_after_exit"),
            }
          : dispatch,
      ),
      error:
        run.status === "active"
          ? tr("orch.run_interrupted_after_exit")
          : run.error,
      lastPauseReason:
        run.status === "active"
          ? "KernelCode stopped while the orchestration run was active."
          : run.lastPauseReason,
    });
  } catch (error) {
    runtime.loaded.delete(id);
    throw error;
  }
}

export async function start(
  runtime: OrchestrationRuntime,
  leadId: string,
  allowedHarnesses: HarnessId[],
  maxWorkers: number,
  approved?: {
    proposalId: string;
    allowedModels: OrchestrationChoice[];
    tasks: OrchestrationTask[];
  },
) {
  if (runtime.starting.has(leadId)) throw new Error(tr("orch.starting_again"));
  runtime.starting.add(leadId);
  try {
    await startRun(runtime, leadId, allowedHarnesses, maxWorkers, approved);
  } finally {
    runtime.starting.delete(leadId);
  }
}

export async function startApproved(
  runtime: OrchestrationRuntime,
  leadId: string,
  proposalId: string,
  proposal: OrchestrationProposal,
) {
  if (proposal.status !== "ready") throw new Error(tr("orch.review_first"));
  const settings = validateOrchestrationSettings(proposal.settings);
  const planned = validateProposedTasks(
    proposal.tasks,
    settings,
    proposal.checkoutCwd ?? proposal.cwd,
  );
  const lead = runtime.host?.session(leadId);
  if (
    !lead ||
    !sameCheckout(lead.cwd, proposal.cwd) ||
    !sameCheckout(
      lead.worktreeCwd ?? lead.cwd,
      proposal.checkoutCwd ?? proposal.cwd,
    )
  )
    throw new Error(tr("orch.return_checkout"));
  const available = runtime.host!.choices();
  const allowedModels = settings.choices.filter((choice) =>
    available.some(
      (entry) =>
        entry.harness === choice.harness &&
        entry.models.some((model) => model.id === choice.model),
    ),
  );
  if (
    planned.some(
      (task) =>
        !allowedModels.some(
          (choice) =>
            choice.harness === task.harness && choice.model === task.model,
        ),
    )
  )
    throw new Error(tr("orch.model_gone"));
  const ids = new Map(planned.map((task) => [task.id, crypto.randomUUID()]));
  const tasks: OrchestrationTask[] = await Promise.all(
    planned.map(async (task) => ({
      ...task,
      id: ids.get(task.id)!,
      assignmentId: task.id,
      sessionId: crypto.randomUUID(),
      scopes: await runtime.store.scopes(
        lead.worktreeCwd ?? lead.cwd,
        task.files,
      ),
      dependsOn: task.dependsOn.map((id) => ids.get(id)!),
      status: "queued",
      accepted: false,
      delivered: true,
      result: "",
      workspacePolicy: "isolated-child",
    })),
  );
  const currentLead = runtime.host?.session(leadId);
  if (
    !currentLead ||
    !sameCheckout(
      currentLead.worktreeCwd ?? currentLead.cwd,
      proposal.checkoutCwd ?? proposal.cwd,
    )
  )
    throw new Error("Return to the proposal's checkout before starting");
  await start(
    runtime,
    leadId,
    [...new Set(allowedModels.map((choice) => choice.harness))],
    settings.maxWorkers,
    {
      proposalId,
      allowedModels,
      tasks,
    },
  );
  runtime.host!.submit(
    leadId,
    `The user confirmed the orchestration card, including any edits. The app has already queued the exact assignments below; do not delegate duplicates. Supervise them through the control CLI, review their changes, request corrections when needed, and finish the original request.\n\nOriginal request:\n${proposal.request}\n\nApproved assignments:\n${JSON.stringify(tasks.map(({ id, title, prompt, harness, model, modelSettings, files, dependsOn }) => ({ taskId: id, title, prompt, harness, model, modelSettings, files, dependsOn })))}`,
    (outcome) => {
      if (outcome.status !== "completed")
        void pause(
          runtime,
          leadId,
          outcome.error ?? tr("orch.pause_lead_interrupted"),
        ).catch(logError);
    },
  );
}

async function startRun(
  runtime: OrchestrationRuntime,
  leadId: string,
  allowedHarnesses: HarnessId[],
  maxWorkers: number,
  approved?: {
    proposalId: string;
    allowedModels: OrchestrationChoice[];
    tasks: OrchestrationTask[];
  },
) {
  const lead = runtime.host?.session(leadId);
  if (!lead) throw new Error(tr("orch.lead_gone"));
  if (lead.busy)
    throw new Error(
      runtime.run(leadId)?.status === "paused"
        ? tr("orch.wait_lead_resume")
        : tr("orch.wait_lead_run"),
    );
  const workspace = workspaceIdentity(
    lead.cwd,
    lead.worktreeCwd ?? lead.cwd,
    lead.branch,
  );
  if (!Number.isInteger(maxWorkers) || maxWorkers < 1 || maxWorkers > 4)
    throw new Error(tr("orch.workers_1_4"));
  const available = runtime.host!.choices().map((choice) => choice.harness);
  if (
    !allowedHarnesses.length ||
    allowedHarnesses.some((id) => !available.includes(id))
  )
    throw new Error(tr("orch.harnesses_installed"));
  const previous = runtime.run(leadId);
  if (
    previous?.status === "active" ||
    (approved && previous?.status === "paused")
  )
    throw new Error(tr("orch.stop_current"));
  if (previous?.tasks.some(activeTask))
    throw new Error(
      previous.status === "paused"
        ? tr("orch.wait_agents_resume")
        : tr("orch.stop_workers"),
    );
  if (
    previous?.status === "paused" &&
    !sameCheckout(orchestrationCheckoutCwd(previous), workspace.checkoutCwd)
  )
    throw new Error(tr("orch.return_checkout_resume"));
  const blocker = resumeBlocker(runtime, leadId, workspace.checkoutCwd);
  if (blocker) {
    const label = blocker.title.trim() || blocker.id;
    throw new Error(
      tr("orch.checkout_busy", {
        name: label,
        action:
          previous?.status === "paused"
            ? tr("orch.action_resuming")
            : tr("orch.action_starting"),
      }),
    );
  }
  const [canonicalRoot] = await runtime.store.scopes(workspace.checkoutCwd, [
    ".",
  ]);
  const cli = await runtime.store.enable(leadId, workspace.checkoutCwd);
  const resumedTasks =
    previous?.status === "paused"
      ? previous.tasks.map((task) =>
          task.status === "interrupted"
            ? {
                ...task,
                status: "queued" as const,
                error: undefined,
                delivered: true,
                accepted: false,
                activeDispatchId: undefined,
                recoveryPrompt:
                  task.recoveryPrompt ??
                  recoveryTurn(
                    previous.error ??
                      previous.lastPauseReason ??
                      "the run was paused",
                  ),
              }
            : task,
        )
      : [];
  try {
    await runtime.host!.stop(leadId); // Refresh the child environment before its next turn.
    await runtime.commit({
      version: 2,
      leadId,
      cwd: lead.cwd,
      workspace,
      canonicalRoot,
      cli,
      status: "active",
      allowedHarnesses: [...new Set(allowedHarnesses)],
      allowedModels:
        approved?.allowedModels ??
        (previous?.status === "paused" ? previous.allowedModels : undefined),
      proposalId:
        approved?.proposalId ??
        (previous?.status === "paused" ? previous.proposalId : undefined),
      maxWorkers,
      tasks:
        approved?.tasks ?? (previous?.status === "paused" ? resumedTasks : []),
      dispatches:
        previous?.status === "paused" ? (previous.dispatches ?? []) : [],
      continuations: 0,
      requests: previous?.status === "paused" ? previous.requests : {},
      lastPauseReason:
        previous?.status === "paused"
          ? (previous.error ?? previous.lastPauseReason)
          : undefined,
    });
  } catch (error) {
    await runtime.store.disable(leadId);
    throw error;
  }
  runtime.requestPump();
  syncOrchestrator(runtime);
}
