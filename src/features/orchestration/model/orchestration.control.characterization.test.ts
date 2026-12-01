import { describe, expect, it, vi } from "vitest";
import {
  installOrchestrationTestHooks,
  setup,
} from "../../../test/fixtures/orchestration";

installOrchestrationTestHooks();

describe("orchestration control characterization", () => {
  it("keeps the list and get view shape", async () => {
    const f = setup();
    await f.start();

    const empty = (await f.call("list")) as {
      run: Record<string, unknown> & { tasks: unknown[] };
      harnesses: unknown[];
    };
    expect(empty.run).toMatchObject({
      leadId: "lead",
      status: "active",
      tasks: [],
    });
    expect(empty.run.cli).toBeUndefined();
    expect(empty.run.requests).toBeUndefined();
    expect(empty.harnesses).toEqual([
      {
        harness: "opencode",
        models: [{ id: "opencode:test", name: "Test" }],
      },
    ]);

    await f.delegate(["src/a"]);
    await f.settled(() => expect(f.host.submit).toHaveBeenCalledOnce());
    const task = f.tasks()[0];

    const list = (await f.call("list")) as {
      run: { tasks: Array<Record<string, unknown>> };
    };
    expect(list.run.tasks[0]).toMatchObject({
      id: task.id,
      sessionId: task.sessionId,
      title: "Task",
      files: ["src/a"],
      status: "running",
    });
    expect("prompt" in list.run.tasks[0]).toBe(true);
    expect(list.run.tasks[0].prompt).toBeUndefined();
    expect("scopes" in list.run.tasks[0]).toBe(true);
    expect(list.run.tasks[0].scopes).toBeUndefined();
    expect(list.run.tasks[0].waitingFor).toBeUndefined();
    expect(list.run.tasks[0].needsInput).toBeUndefined();

    const view = (await f.call("get", { taskId: task.id })) as Record<
      string,
      unknown
    >;
    expect(view).toMatchObject({
      id: task.id,
      prompt: "Implement the bounded change",
      files: ["src/a"],
      runStatus: "active",
    });
    expect(view.scopes).toBeUndefined();
    expect(view.recovery).toBeUndefined();
    expect(view.waitingFor).toBeUndefined();
    expect(view.needsInput).toBeUndefined();
  });

  it("records receipts and keeps the message and retry task transition", async () => {
    const f = setup();
    await f.start();
    const delegateInput = {
      title: "Task",
      prompt: "Implement the bounded change",
      harness: "opencode",
      files: ["src/a"],
    };
    const delegated = (await f.call(
      "delegate",
      delegateInput,
      "delegate-receipt",
    )) as Record<string, unknown>;
    await f.settled(() => expect(f.host.submit).toHaveBeenCalledOnce());
    expect(f.saved.get("lead")?.requests["delegate-receipt"]).toEqual({
      signature: JSON.stringify({
        action: "delegate",
        input: delegateInput,
      }),
      result: delegated,
    });

    const task = f.tasks()[0];
    f.completions.get(task.sessionId)!({
      status: "completed",
      text: "Done",
    });
    await f.settled(() => expect(f.tasks()[0].status).toBe("completed"));

    const messageInput = { taskId: task.id, text: "  Follow up  " };
    await expect(
      f.call("message", messageInput, "message-receipt"),
    ).resolves.toEqual({ taskId: task.id, status: "queued" });
    expect(f.saved.get("lead")?.requests["message-receipt"]).toEqual({
      signature: JSON.stringify({
        action: "message",
        input: messageInput,
      }),
      result: { taskId: task.id, status: "queued" },
    });
    await f.settled(() => expect(f.tasks()[0].status).toBe("running"));
    expect(f.tasks()[0]).toMatchObject({
      prompt: "Follow up",
      files: ["src/a"],
      accepted: false,
      result: "",
      delivered: true,
      activeDispatchId: expect.any(String),
      acceptedDispatchId: undefined,
    });

    f.completions.get(task.sessionId)!({
      status: "completed",
      text: "Done again",
    });
    await f.settled(() => expect(f.tasks()[0].status).toBe("completed"));

    const retryInput = {
      taskId: task.id,
      text: "Retry with the narrower scope",
      files: ["src/b"],
    };
    await expect(
      f.call("retry", retryInput, "retry-receipt"),
    ).resolves.toEqual({
      taskId: task.id,
      status: "queued",
      files: ["src/b"],
    });
    expect(f.saved.get("lead")?.requests["retry-receipt"]).toEqual({
      signature: JSON.stringify({
        action: "retry",
        input: retryInput,
      }),
      result: {
        taskId: task.id,
        status: "queued",
        files: ["src/b"],
      },
    });
    await f.settled(() => expect(f.tasks()[0].status).toBe("running"));
    expect(f.tasks()[0]).toMatchObject({
      prompt: "Retry with the narrower scope",
      files: ["src/b"],
      scopes: ["/repo/src/b"],
      accepted: false,
      result: "",
      delivered: true,
      activeDispatchId: expect.any(String),
      acceptedDispatchId: undefined,
    });
  });

  it("keeps review and finish state when cleanup cannot complete", async () => {
    const f = setup();
    await f.start();
    await f.delegate(["src/a"]);
    await f.settled(() => expect(f.host.submit).toHaveBeenCalledOnce());
    const task = f.tasks()[0];
    const dispatchId = task.activeDispatchId!;
    f.completions.get(task.sessionId)!({
      status: "completed",
      text: "Done",
    });
    await f.settled(() => expect(f.tasks()[0].status).toBe("completed"));
    vi.mocked(f.host.cleanupWorker).mockResolvedValue(false);

    await expect(f.call("review", { taskId: task.id })).resolves.toEqual({
      accepted: true,
      integrated: true,
      cleaned: false,
    });
    const reviewed = f.saved.get("lead")!;
    expect(reviewed.tasks[0]).toMatchObject({
      id: task.id,
      accepted: true,
      acceptedDispatchId: dispatchId,
      workspace: { checkoutCwd: `/worktrees/${task.id}` },
    });
    expect(reviewed.dispatches?.[0]).toMatchObject({
      id: dispatchId,
      stage: "integrated",
    });

    await expect(f.call("finish")).resolves.toEqual({
      finished: true,
      cleanupPending: [`/worktrees/${task.id}`],
    });
    expect(f.saved.get("lead")).toMatchObject({
      status: "finished",
      tasks: [
        {
          id: task.id,
          accepted: true,
          workspace: { checkoutCwd: `/worktrees/${task.id}` },
        },
      ],
    });
    expect(f.store.disable).toHaveBeenCalledWith("lead");
  });
});
