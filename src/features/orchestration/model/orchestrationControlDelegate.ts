import { HARNESSES, type HarnessId } from "../../sessions/model/session";
import {
  orchestrationCheckoutCwd,
  type OrchestrationTask,
} from "./orchestrationState";
import { listed, strings, text } from "./orchestrationPrompt";
import type { ControlSession } from "./orchestrationControlSession";

export async function delegateControl(
  session: ControlSession,
): Promise<unknown> {
  const { runtime, run, input } = session;
  if (run.tasks.length >= 40)
    throw new Error("This run has reached its 40-task limit");
  const harness = text(input.harness, "harness") as HarnessId;
  if (!HARNESSES.includes(harness) || !run.allowedHarnesses.includes(harness))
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
        (allowed) => allowed.harness === harness && allowed.model === model.id,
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
      !run.tasks.some((item) => item.id === id && item.status !== "cancelled"),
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
  return session.record(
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
