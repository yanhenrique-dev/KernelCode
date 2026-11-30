import { activeTask, tr } from "./orchestrationPrompt";
import { logError } from "../../../shared/lib/log";
import type { OrchestrationRuntime } from "./orchestrationRuntime";
import { pause } from "./orchestrationLifecycle";

export function syncOrchestrator(runtime: OrchestrationRuntime) {
  for (const run of runtime.runs) {
    if (run.status !== "active") continue;
    // A blocked worker changes no run state, so `wait` needs telling.
    const keys = runtime.blockedKeys(run).join(",");
    if (runtime.blocked.get(run.leadId) !== keys) {
      runtime.blocked.set(run.leadId, keys);
      runtime.emit();
    }
  }
  for (const run of runtime.runs) {
    if (run.status !== "active" || runtime.waking.has(run.leadId)) continue;
    const lead = runtime.host?.session(run.leadId);
    if (!lead || lead.busy || lead.queuedMessages?.length) continue;
    const announced = runtime.announced.get(run.leadId) ?? new Set<string>();
    const results = run.tasks.filter((task) => !task.delivered);
    const blocked = runtime
      .blockedKeys(run)
      .filter((key) => !announced.has(key));
    if (!results.length && !blocked.length) continue;
    runtime.waking.add(run.leadId);
    // Let session state settle before checking idle; never interrupt user input.
    setTimeout(() => {
      void (async () => {
        try {
          const current = runtime.run(run.leadId);
          const session = runtime.host?.session(run.leadId);
          if (
            !current ||
            current.status !== "active" ||
            !session ||
            session.busy ||
            session.queuedMessages?.length
          )
            return;
          const results = current.tasks.filter(
            (task) =>
              !task.delivered && !activeTask(task) && task.status !== "queued",
          );
          const seen = runtime.announced.get(run.leadId) ?? new Set<string>();
          const waiting = current.tasks.flatMap((task) => {
            const pending = runtime.pendingInput(task);
            const key = pending && `${task.id}:${pending.requestId}`;
            return key && !seen.has(key) ? [{ task, pending, key }] : [];
          });
          if (!results.length && !waiting.length) return;
          if (current.continuations >= 20) {
            await pause(runtime, run.leadId, tr("orch.continuation_limit"));
            return;
          }
          await runtime.commit({
            ...current,
            continuations: current.continuations + 1,
            lastPauseReason: undefined,
            tasks: current.tasks.map((task) =>
              results.some((item) => item.id === task.id)
                ? { ...task, delivered: true }
                : task,
            ),
          });
          runtime.announced.set(
            run.leadId,
            new Set([...seen, ...waiting.map((entry) => entry.key)]),
          );
          const summary = results
            .map(
              (task) =>
                `${task.id} — ${task.title}: ${task.status}\n${task.error ?? ""}\n${task.result.slice(-4000)}`,
            )
            .join("\n\n");
          const asks = waiting
            .map(
              ({ task, pending }) =>
                `${task.id} — ${task.title} needs ${pending.kind === "approval" ? "an approval" : "an answer"} (requestId ${pending.requestId}): ${pending.label}\n${pending.detail?.slice(0, 2000) ?? ""}${
                  pending.questions
                    ? `\n${JSON.stringify(pending.questions)}`
                    : ""
                }`,
            )
            .join("\n\n");
          const body = [
            current.lastPauseReason
              ? `Previous interruption: ${current.lastPauseReason}\nInterrupted workers were continued from their retained checkouts. Inspect their results normally before review. Policy-blocked tasks were not restarted; correct or explicitly re-scope those tasks before retrying them. Dependent validation remains queued until its prerequisites pass review.`
              : "",
            results.length
              ? `Worker results are ready. Review the work, request corrections through the CLI when needed, and finish the original task.\n\n${summary}`
              : "",
            waiting.length
              ? `These agents are blocked waiting on you. Decide each one with respond or answer; they stay stopped until you do. Judge it against the task you assigned, and ask the user in this conversation only when the call is genuinely theirs to make.\n\n${asks}`
              : "",
          ]
            .filter(Boolean)
            .join("\n\n");
          runtime.host!.submit(run.leadId, body, (outcome) => {
            if (outcome.status !== "completed") {
              void pause(
                runtime,
                run.leadId,
                outcome.error ?? tr("orch.lead_continuation_interrupted"),
                (current) => ({
                  ...current,
                  tasks: current.tasks.map((task) =>
                    results.some((item) => item.id === task.id)
                      ? { ...task, delivered: false }
                      : task,
                  ),
                }),
              ).catch(logError);
            } else syncOrchestrator(runtime);
          });
        } catch (error) {
          logError("Orchestration continuation failed", error);
        } finally {
          runtime.waking.delete(run.leadId);
        }
      })();
    }, 0);
  }
}
