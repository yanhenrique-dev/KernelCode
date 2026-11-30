import { describe, expect, it, vi } from "vitest";
import { Orchestrator } from "./orchestration";
import {
  installOrchestrationTestHooks,
  setup,
} from "../../../test/fixtures/orchestration";

installOrchestrationTestHooks();

describe("orchestration recovery", () => {
  it("reports a cancelled dirty worktree instead of silently orphaning it", async () => {
    const f = setup();
    await f.start();
    await f.delegate(["src/a"]);
    await f.settled(() =>
      expect(f.tasks()[0].workspace?.checkoutCwd).toContain("/worktrees/"),
    );
    const task = f.tasks()[0];
    vi.mocked(f.host.cleanupWorker).mockResolvedValue(false);

    await f.call("cancel", { taskId: task.id });
    const result = await f.call("finish");

    expect(result).toEqual({
      finished: true,
      cleanupPending: [`/worktrees/${task.id}`],
    });
    expect(f.tasks()[0].workspace?.checkoutCwd).toBe(`/worktrees/${task.id}`);
    expect(f.host.cleanupWorker).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ id: task.id }),
      true,
    );
  });

  it("keeps an isolated worker recoverable when integration conflicts", async () => {
    const f = setup();
    await f.start();
    await f.delegate(["src/a"]);
    await f.settled(() => expect(f.host.submit).toHaveBeenCalledOnce());
    const task = f.tasks()[0];
    f.completions.get(task.sessionId)!({
      status: "completed",
      text: "Done",
    });
    await f.settled(() => expect(f.tasks()[0].status).toBe("completed"));
    vi.mocked(f.host.integrateWorker).mockRejectedValueOnce(
      new Error("lead checkout changed"),
    );

    await expect(f.call("review", { taskId: task.id })).rejects.toThrow(
      "lead checkout changed",
    );
    expect(f.tasks()[0].accepted).toBe(false);
    expect(f.tasks()[0].workspace?.checkoutCwd).toBe(`/worktrees/${task.id}`);
    expect(f.host.cleanupWorker).not.toHaveBeenCalled();

    await f.call("review", { taskId: task.id });
    expect(f.tasks()[0].accepted).toBe(true);
    expect(f.host.integrateWorker).toHaveBeenCalledTimes(2);
  });

  it("does not let a late completion settle a newer retry", async () => {
    const f = setup();
    await f.start();
    await f.delegate(["src/a"]);
    await f.settled(() => expect(f.host.submit).toHaveBeenCalledOnce());
    const task = f.tasks()[0];
    const late = f.completions.get(task.sessionId)!;

    await f.call("cancel", { taskId: task.id });
    await f.call("message", { taskId: task.id, text: "Retry" });
    await f.settled(() => expect(f.host.submit).toHaveBeenCalledTimes(2));
    const retryDispatchId = f.tasks()[0].activeDispatchId!;
    late({ status: "completed", text: "Stale result" });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(f.tasks()[0]).toMatchObject({
      status: "running",
      activeDispatchId: retryDispatchId,
      result: "",
    });
    expect(f.manager.run("lead")?.dispatches).toHaveLength(2);
  });

  it("does not dispatch a worker if its task cannot be persisted", async () => {
    const f = setup();
    await f.start();
    f.store.save.mockRejectedValueOnce(new Error("Disk full"));
    await expect(f.delegate(["a"])).rejects.toThrow("Disk full");
    expect(f.manager.run("lead")!.status).toBe("paused");
    expect(f.host.submit).not.toHaveBeenCalled();
  });

  it("stops an active worker if saving another assignment fails", async () => {
    const f = setup();
    await f.start();
    await f.delegate(["a"]);
    await f.settled(() => expect(f.host.submit).toHaveBeenCalledTimes(1));
    f.store.save.mockRejectedValueOnce(new Error("Disk full"));
    await expect(f.delegate(["b"])).rejects.toThrow("Disk full");
    expect(f.host.stop).toHaveBeenCalledWith(f.tasks()[0].sessionId);
    expect(f.manager.run("lead")!.status).toBe("paused");
    expect(f.host.submit).toHaveBeenCalledTimes(1);
  });

  it("ignores failed write reports and discards late checks from cancelled attempts", async () => {
    const f = setup();
    await f.start();
    await f.delegate(["brief.py"]);
    await f.settled(() => expect(f.host.submit).toHaveBeenCalledOnce());
    const task = f.tasks()[0];
    const event = {
      type: "tool.updated" as const,
      callId: "outside",
      title: "Write",
      status: "failed",
      preview: { kind: "write" as const, path: "/outside.py" },
    };
    f.manager.observe(task.sessionId, event);
    expect(f.store.resolvePath).not.toHaveBeenCalled();
    let resolve!: (path: string) => void;
    f.store.resolvePath.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    f.manager.observe(task.sessionId, { ...event, status: "running" });
    f.completions.get(task.sessionId)!({
      status: "completed",
      text: "Old result awaiting its write check",
    });
    await f.call("cancel", { taskId: task.id });
    await f.call("message", {
      taskId: task.id,
      text: "Try again within scope",
    });
    await f.settled(() => expect(f.host.submit).toHaveBeenCalledTimes(2));
    resolve("/outside.py");
    await new Promise((done) => setTimeout(done, 0));
    expect(f.manager.run("lead")!.status).toBe("active");
    expect(f.tasks()[0].status).toBe("running");
    await f.manager.stopRun("lead");
  });

  it("holds ownership until a cancelled process has stopped", async () => {
    const f = setup();
    await f.start();
    await f.delegate(["a"]);
    await f.delegate(["a"]);
    await f.settled(() => expect(f.host.submit).toHaveBeenCalledTimes(1));
    let stopped!: () => void;
    vi.mocked(f.host.stop).mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          stopped = resolve;
        }),
    );
    const cancel = f.call("cancel", { taskId: f.tasks()[0].id });
    await f.settled(() => expect(f.tasks()[0].status).toBe("cancelling"));
    expect(f.tasks()[1].status).toBe("queued");
    stopped();
    await cancel;
    await f.settled(() => expect(f.tasks()[1].status).toBe("running"));
  });

  it("keeps results available and pauses when the lead cannot continue", async () => {
    const f = setup();
    await f.start();
    await f.delegate(["a"]);
    await f.settled(() => expect(f.host.submit).toHaveBeenCalledTimes(1));
    f.lead.busy = false;
    f.completions.get(f.tasks()[0].sessionId)!({
      status: "completed",
      text: "Result",
    });
    await f.settled(() => expect(f.host.submit).toHaveBeenCalledTimes(2));
    f.completions.get("lead")!({
      status: "failed",
      text: "",
      error: "Provider unavailable",
    });
    await f.settled(() =>
      expect(f.manager.run("lead")!.status).toBe("paused"),
    );
    expect(f.tasks()[0].delivered).toBe(false);
    f.manager.sync();
    expect(f.host.submit).toHaveBeenCalledTimes(2);
  });

  it("recovers interrupted tasks without claiming completion and continues them on Resume", async () => {
    const f = setup();
    await f.start();
    await f.delegate(["a"]);
    await f.settled(() => expect(f.host.submit).toHaveBeenCalledOnce());
    await f.settled(() => expect(f.tasks()[0].status).toBe("running"));
    await f.settled(() =>
      expect(f.saved.get("lead")?.tasks[0].status).toBe("running"),
    );
    const restored = new Orchestrator(f.store);
    restored.bind(f.host);
    await restored.hydrate("lead");
    expect(restored.run("lead")?.status).toBe("paused");
    expect(restored.run("lead")?.tasks[0].status).toBe("interrupted");
    expect(f.host.submit).toHaveBeenCalledTimes(1);
    await restored.start("lead", ["opencode"], 2);
    await f.settled(() => expect(f.host.submit).toHaveBeenCalledTimes(2));
    expect(restored.run("lead")?.tasks[0].status).toBe("running");
    expect(vi.mocked(f.host.submit).mock.calls[1][1]).toContain(
      "Continue the existing assignment",
    );
    await restored.stopRun("lead");
  });
});
