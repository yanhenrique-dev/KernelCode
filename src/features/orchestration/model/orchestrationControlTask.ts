import type { UserQuestionReply } from "../../sessions/model/userQuestion";
import {
  activeTask,
  questionAnswers,
  strings,
  text,
} from "./orchestrationPrompt";
import { orchestrationCheckoutCwd } from "./orchestrationState";
import { cancelTask } from "./orchestrationLifecycle";
import type { ControlSession } from "./orchestrationControlSession";

export async function messageControl(
  session: ControlSession,
): Promise<unknown> {
  const { run, input } = session;
  const target = session.task();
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
  return session.changeTask(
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

export async function retryControl(session: ControlSession): Promise<unknown> {
  const { runtime, run, input } = session;
  const target = session.task();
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
  return session.changeTask(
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

export async function steerControl(session: ControlSession): Promise<unknown> {
  const { runtime, run, input } = session;
  const target = session.task();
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
  return session.record(runtime.run(run.leadId)!, {
    taskId: target.id,
    steered: true,
  });
}

export async function cancelControl(session: ControlSession): Promise<unknown> {
  const { runtime, run } = session;
  await cancelTask(runtime, run.leadId, session.task().id);
  return session.record(runtime.run(run.leadId)!, { cancelled: true });
}

export async function respondControl(
  session: ControlSession,
): Promise<unknown> {
  const { runtime, run, input } = session;
  const target = session.task();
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
  runtime.host!.respondApproval(target.sessionId, pending.requestId, decision);
  return session.record(runtime.run(run.leadId)!, {
    taskId: target.id,
    decision,
  });
}

export async function answerControl(session: ControlSession): Promise<unknown> {
  const { runtime, run, input } = session;
  const target = session.task();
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
  return session.record(runtime.run(run.leadId)!, {
    taskId: target.id,
    answered: reply.kind === "answered",
  });
}
