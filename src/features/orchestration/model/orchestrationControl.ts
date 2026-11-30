import { HARNESSES, type HarnessId } from "../../sessions/model/session";
import type { UserQuestionReply } from "../../sessions/model/userQuestion";
import {
  orchestrationCheckoutCwd,
  type OrchestrationRun,
  type OrchestrationTask,
} from "./orchestrationState";
import {
  activeTask,
  checkFields,
  listed,
  messageOf,
  questionAnswers,
  strings,
  text,
} from "./orchestrationPrompt";
import type { OrchestrationRuntime } from "./orchestrationRuntime";
import { cancelTask } from "./orchestrationLifecycle";

export async function handleControl(
  runtime: OrchestrationRuntime,
  leadId: string,
  requestId: string,
  action: string,
  input: Record<string, unknown>,
): Promise<unknown> {
  checkFields(action, input);
  const signature = JSON.stringify({ action, input });
  const key = `${leadId}:${requestId}`;
  const receipts = runtime.persisted.get(leadId)?.requests;
  const previous =
    receipts &&
    Object.prototype.hasOwnProperty.call(receipts, requestId) &&
    typeof receipts[requestId]?.signature === "string"
      ? receipts[requestId]
      : undefined;
  if (previous) {
    if (previous.signature !== signature)
      throw new Error("Request ID was already used with different input");
    return previous.result;
  }
  const pending = runtime.inflight.get(key);
  if (pending) {
    if (pending.signature !== signature)
      throw new Error("Request ID was already used with different input");
    return pending.promise;
  }
  if (action === "wait") return waitControl(runtime, leadId, input);
  const result = runtime.actions
    .catch(() => undefined)
    .then(async () => {
      const run = runtime.run(leadId);
      if (!run) throw new Error("No orchestration run was found for this lead");
      if (run.status !== "active" && !["list", "get"].includes(action))
        throw new Error(runtime.inactiveReason(run));
      if (
        !["list", "get"].includes(action) &&
        Object.keys(run.requests).length >= 512
      )
        throw new Error(
          "Run command limit reached. Stop the run and start another after reviewing the files.",
        );
      return executeControl(runtime, run, action, input, requestId, signature);
    });
  runtime.actions = result.then(
    () => undefined,
    () => undefined,
  );
  runtime.inflight.set(key, { signature, promise: result });
  try {
    return await result;
  } finally {
    runtime.inflight.delete(key);
    runtime.requestPump();
  }
}

async function executeControl(
  runtime: OrchestrationRuntime,
  run: OrchestrationRun,
  action: string,
  input: Record<string, unknown>,
  requestId: string,
  signature: string,
): Promise<unknown> {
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
    const current = runtime.run(run.leadId)!;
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
    const found = runtime
      .run(run.leadId)!
      .tasks.find((entry) => entry.id === id);
    if (!found)
      throw new Error(
        "Task does not belong to this run. Use a taskId returned by delegate or list.",
      );
    return found;
  };
  switch (action) {
    case "list":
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
    case "get": {
      // The fields list reports, plus this task's own prompt.
      const target = task();
      return {
        ...target,
        runStatus: run.status,
        recovery:
          run.status === "active" ? undefined : runtime.inactiveReason(run),
        scopes: undefined,
        waitingFor: runtime.waitingFor(runtime.run(run.leadId)!, target),
        needsInput: runtime.pendingInput(target),
      };
    }
    case "delegate": {
      if (run.tasks.length >= 40)
        throw new Error("This run has reached its 40-task limit");
      const harness = text(input.harness, "harness") as HarnessId;
      if (
        !HARNESSES.includes(harness) ||
        !run.allowedHarnesses.includes(harness)
      )
        throw new Error(
          `Harness "${harness}" is not allowed in this run. Allowed: ${listed(run.allowedHarnesses)}.`,
        );
      const choice = runtime
        .host!.choices()
        .find((entry) => entry.harness === harness);
      if (!choice) throw new Error("Worker harness is unavailable");
      const permittedModels = choice.models.filter(
        (model) =>
          !run.allowedModels ||
          run.allowedModels.some(
            (allowed) =>
              allowed.harness === harness && allowed.model === model.id,
          ),
      );
      const model =
        input.model == null
          ? permittedModels[0]?.id
          : text(input.model, "model", 256);
      if (!model || !permittedModels.some((item) => item.id === model))
        throw new Error(
          `Choose a model ID returned by list for ${harness}: ${listed(permittedModels.map((item) => item.id)) || "none available"}.`,
        );
      const title = text(input.title, "title", 160);
      const prompt = text(input.prompt, "prompt");
      const files = strings(input.files, "files");
      if (!files.length)
        throw new Error(
          "Declare at least one file/directory scope in files, or '.' for exclusive checkout access",
        );
      const dependsOn = strings(input.dependsOn ?? [], "dependsOn", 40);
      const missing = dependsOn.filter(
        (id) =>
          !run.tasks.some(
            (item) => item.id === id && item.status !== "cancelled",
          ),
      );
      if (missing.length)
        throw new Error(
          `dependsOn must hold taskIds from this run; unknown or cancelled: ${listed(missing)}.`,
        );
      const scopes = await runtime.store.scopes(
        orchestrationCheckoutCwd(run),
        files,
      );
      const created: OrchestrationTask = {
        id: crypto.randomUUID(),
        sessionId: crypto.randomUUID(),
        title,
        prompt,
        files,
        scopes,
        dependsOn,
        harness,
        model,
        status: "queued",
        accepted: false,
        result: "",
        delivered: true,
        workspacePolicy: "isolated-child",
      };
      const current = runtime.run(run.leadId)!;
      return record(
        {
          ...current,
          tasks: [...current.tasks, created],
        },
        {
          taskId: created.id,
          sessionId: created.sessionId,
          status: "queued",
        },
      );
    }
    case "message": {
      const target = task();
      if (activeTask(target) || target.status === "queued")
        throw new Error(
          `Wait for this worker or cancel it before sending a new turn; ${target.title} is ${target.status}.`,
        );
      if (
        run.tasks.some(
          (entry) =>
            entry.dependsOn.includes(target.id) &&
            entry.status !== "queued" &&
            entry.status !== "cancelled",
        )
      )
        throw new Error(
          "A dependent task has already started; create a separate correction task after it finishes",
        );
      return changeTask(
        target.id,
        {
          prompt: text(input.text, "text"),
          status: "queued",
          accepted: false,
          result: "",
          error: undefined,
          recoveryPrompt: undefined,
          delivered: true,
          activeDispatchId: undefined,
          acceptedDispatchId: undefined,
        },
        { taskId: target.id, status: "queued" },
      );
    }
    case "retry": {
      const target = task();
      if (activeTask(target) || target.status === "queued")
        throw new Error(
          `Wait for this worker or cancel it before retrying; ${target.title} is ${target.status}.`,
        );
      if (
        run.tasks.some(
          (entry) =>
            entry.dependsOn.includes(target.id) &&
            entry.status !== "queued" &&
            entry.status !== "cancelled",
        )
      )
        throw new Error(
          "A dependent task has already started; create a separate correction task after it finishes",
        );
      const files = strings(input.files, "files");
      if (!files.length)
        throw new Error(
          "Declare at least one corrected project-relative file/directory scope, or '.' for the whole checkout",
        );
      const current = runtime.run(run.leadId)!;
      const scopes = await runtime.store.scopes(
        orchestrationCheckoutCwd(current),
        files,
      );
      return changeTask(
        target.id,
        {
          prompt: text(input.text, "text"),
          files,
          scopes,
          writeScopes: undefined,
          status: "queued",
          accepted: false,
          result: "",
          error: undefined,
          recoveryPrompt: undefined,
          delivered: true,
          activeDispatchId: undefined,
          acceptedDispatchId: undefined,
        },
        { taskId: target.id, status: "queued", files },
      );
    }
    case "steer": {
      const target = task();
      if (target.status !== "running")
        throw new Error(
          `Only a running agent can be steered; ${target.title} is ${target.status}. ${
            target.status === "queued"
              ? "It has not started yet, so edit it with message instead."
              : "Send it a fresh turn with message."
          }`,
        );
      const guidance = text(input.text, "text");
      await runtime.host!.steer(target.sessionId, guidance);
      return record(runtime.run(run.leadId)!, {
        taskId: target.id,
        steered: true,
      });
    }
    case "cancel":
      await cancelTask(runtime, run.leadId, task().id);
      return record(runtime.run(run.leadId)!, { cancelled: true });
    case "respond": {
      const target = task();
      const pending = runtime.pendingInput(target);
      if (pending?.kind !== "approval")
        throw new Error(
          `${target.title} is not waiting on an approval. Read needsInput from list or wait before responding.`,
        );
      if (input.requestId !== pending.requestId)
        throw new Error(
          `Stale requestId. ${target.title} is waiting on ${pending.requestId}.`,
        );
      const decision = text(input.decision, "decision", 16);
      if (decision !== "allow" && decision !== "always" && decision !== "deny")
        throw new Error('decision must be "allow", "always" or "deny"');
      runtime.host!.respondApproval(
        target.sessionId,
        pending.requestId,
        decision,
      );
      return record(runtime.run(run.leadId)!, {
        taskId: target.id,
        decision,
      });
    }
    case "answer": {
      const target = task();
      const pending = runtime.pendingInput(target);
      if (pending?.kind !== "question")
        throw new Error(
          `${target.title} is not waiting on a question. Read needsInput from list or wait before answering.`,
        );
      if (input.requestId !== pending.requestId)
        throw new Error(
          `Stale requestId. ${target.title} is waiting on ${pending.requestId}.`,
        );
      const reply: UserQuestionReply =
        input.skip === true
          ? { kind: "skipped" }
          : {
              kind: "answered",
              answers: questionAnswers(input.answers, pending.questions),
            };
      runtime.host!.answerQuestion(target.sessionId, pending.requestId, reply);
      return record(runtime.run(run.leadId)!, {
        taskId: target.id,
        answered: reply.kind === "answered",
      });
    }
    case "review": {
      let target = task();
      if (target.status !== "completed")
        throw new Error(
          `Only a completed result can be accepted; ${target.title} is ${target.status}. ${
            ["failed", "blocked", "interrupted"].includes(target.status)
              ? "Send it another turn with message, retry it with corrected scope when necessary, or drop it with cancel."
              : "Wait for it to finish, or cancel it."
          }`,
        );
      const dispatchId = target.lastDispatchId;
      if (!dispatchId)
        throw new Error("This task has no completed dispatch to review");
      const isolated = target.workspacePolicy !== "shared";
      if (!target.accepted) {
        if (isolated) {
          if (!target.workspace)
            throw new Error(
              "This worker's isolated checkout is unavailable. Its changes were not accepted.",
            );
          await runtime.patchDispatch(run.leadId, dispatchId, {
            stage: "integration_started",
            cleanupError: undefined,
          });
          await runtime.host!.integrateWorker(runtime.run(run.leadId)!, target);
        }
        const current = runtime.run(run.leadId)!;
        await runtime.commit({
          ...current,
          tasks: current.tasks.map((entry) =>
            entry.id === target.id
              ? {
                  ...entry,
                  accepted: true,
                  acceptedDispatchId: dispatchId,
                }
              : entry,
          ),
          dispatches: (current.dispatches ?? []).map((dispatch) =>
            dispatch.id === dispatchId
              ? {
                  ...dispatch,
                  stage: isolated ? "integrated" : dispatch.stage,
                  updatedAt: Date.now(),
                }
              : dispatch,
          ),
        });
        target = runtime
          .run(run.leadId)!
          .tasks.find((entry) => entry.id === target.id)!;
      }

      let cleaned = !isolated;
      let cleanupError: string | undefined;
      if (isolated) {
        try {
          cleaned = await runtime.host!.cleanupWorker(
            runtime.run(run.leadId)!,
            target,
            false,
          );
        } catch (error) {
          cleanupError = messageOf(error);
        }
        const current = runtime.run(run.leadId)!;
        await runtime.commit({
          ...current,
          tasks: current.tasks.map((entry) =>
            entry.id === target.id && cleaned
              ? { ...entry, workspace: undefined }
              : entry,
          ),
          dispatches: (current.dispatches ?? []).map((dispatch) =>
            dispatch.id === dispatchId
              ? {
                  ...dispatch,
                  ...(cleaned ? { stage: "cleaned" as const } : {}),
                  cleanupError,
                  updatedAt: Date.now(),
                }
              : dispatch,
          ),
        });
      }
      return record(runtime.run(run.leadId)!, {
        accepted: true,
        integrated: isolated,
        cleaned,
        ...(cleanupError ? { cleanupError } : {}),
      });
    }
    case "finish": {
      const outstanding = runtime
        .run(run.leadId)!
        .tasks.filter(
          (entry) => entry.status !== "cancelled" && !entry.accepted,
        );
      if (outstanding.length)
        throw new Error(
          `Review all remaining tasks before finishing. Outstanding: ${listed(
            outstanding.map((entry) => `${entry.title} (${entry.status})`),
          )}. Accept a completed task with review, correct a failed or blocked task with message/retry, or drop it with cancel.`,
        );
      const cleanupPending: string[] = [];
      for (const retained of runtime
        .run(run.leadId)!
        .tasks.filter(
          (entry) => entry.workspacePolicy !== "shared" && entry.workspace,
        )) {
        if (!retained.accepted) {
          const cleaned = await runtime.cleanupUnchangedWorker(
            run.leadId,
            retained.id,
          );
          if (!cleaned) cleanupPending.push(retained.workspace!.checkoutCwd);
          continue;
        }
        const dispatchId = retained.acceptedDispatchId;
        const dispatch = runtime
          .run(run.leadId)!
          .dispatches?.find((entry) => entry.id === dispatchId);
        if (dispatch?.stage === "cleaned") continue;
        try {
          const cleaned = await runtime.host!.cleanupWorker(
            runtime.run(run.leadId)!,
            retained,
            false,
          );
          if (cleaned) {
            const current = runtime.run(run.leadId)!;
            await runtime.commit({
              ...current,
              tasks: current.tasks.map((entry) =>
                entry.id === retained.id
                  ? { ...entry, workspace: undefined }
                  : entry,
              ),
              dispatches: (current.dispatches ?? []).map((entry) =>
                entry.id === dispatchId
                  ? {
                      ...entry,
                      stage: "cleaned",
                      cleanupError: undefined,
                      updatedAt: Date.now(),
                    }
                  : entry,
              ),
            });
          } else cleanupPending.push(retained.workspace!.checkoutCwd);
        } catch (error) {
          cleanupPending.push(retained.workspace!.checkoutCwd);
          if (dispatchId)
            await runtime.patchDispatch(run.leadId, dispatchId, {
              cleanupError: messageOf(error),
            });
        }
      }
      const result = await record(
        { ...runtime.run(run.leadId)!, status: "finished" },
        {
          finished: true,
          ...(cleanupPending.length ? { cleanupPending } : {}),
        },
      );
      await runtime.store.disable(run.leadId);
      return result;
    }
    default:
      throw new Error("Unknown action. Run control --help.");
  }
}
async function waitControl(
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
