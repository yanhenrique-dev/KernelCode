import type { OrchestrationRun } from "./orchestrationState";
import { checkFields } from "./orchestrationPrompt";
import type { OrchestrationRuntime } from "./orchestrationRuntime";
import { delegateControl } from "./orchestrationControlDelegate";
import {
  getControl,
  listControl,
  waitControl,
} from "./orchestrationControlQuery";
import { finishControl, reviewControl } from "./orchestrationControlReview";
import { controlSession } from "./orchestrationControlSession";
import {
  answerControl,
  cancelControl,
  messageControl,
  respondControl,
  retryControl,
  steerControl,
} from "./orchestrationControlTask";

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
  const session = controlSession(runtime, run, input, requestId, signature);
  switch (action) {
    case "list":
      return listControl(session);
    case "get":
      return getControl(session);
    case "delegate":
      return delegateControl(session);
    case "message":
      return messageControl(session);
    case "retry":
      return retryControl(session);
    case "steer":
      return steerControl(session);
    case "cancel":
      return cancelControl(session);
    case "respond":
      return respondControl(session);
    case "answer":
      return answerControl(session);
    case "review":
      return reviewControl(session);
    case "finish":
      return finishControl(session);
    default:
      throw new Error("Unknown action. Run control --help.");
  }
}
