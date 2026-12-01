import { listed, messageOf } from "./orchestrationPrompt";
import type { ControlSession } from "./orchestrationControlSession";

export async function reviewControl(session: ControlSession): Promise<unknown> {
  const { runtime, run } = session;
  let target = session.task();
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
  return session.record(runtime.run(run.leadId)!, {
    accepted: true,
    integrated: isolated,
    cleaned,
    ...(cleanupError ? { cleanupError } : {}),
  });
}

export async function finishControl(session: ControlSession): Promise<unknown> {
  const { runtime, run } = session;
  const outstanding = runtime
    .run(run.leadId)!
    .tasks.filter((entry) => entry.status !== "cancelled" && !entry.accepted);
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
  const result = await session.record(
    { ...runtime.run(run.leadId)!, status: "finished" },
    {
      finished: true,
      ...(cleanupPending.length ? { cleanupPending } : {}),
    },
  );
  await runtime.store.disable(run.leadId);
  return result;
}
