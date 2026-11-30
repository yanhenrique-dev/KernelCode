import { describe, expect, it, vi } from "vitest";
import { newSession } from "../../sessions/model/session";
import type { OrchestrationRun, OrchestrationTask } from "./orchestration";
import {
  installOrchestrationTestHooks,
  proposal,
  setup,
} from "../../../test/fixtures/orchestration";

installOrchestrationTestHooks();

describe("orchestration engine characterization", () => {
  it("notifies every committed snapshot and stops after unsubscribe", async () => {
    const f = setup();
    const listener = vi.fn();
    const unsubscribe = f.manager.subscribe(listener);

    await f.start();
    expect(listener).toHaveBeenCalled();
    const before = listener.mock.calls.length;

    unsubscribe();
    await f.delegate(["a"]);
    expect(listener.mock.calls.length).toBe(before);
  });

  it("only wraps the lead prompt while the run is active", async () => {
    const f = setup();
    expect(f.manager.prompt("lead", "Hello")).toBe("Hello");

    f.lead.busy = false;
    await f.start();
    const wrapped = f.manager.prompt("lead", "Hello");

    expect(wrapped).toMatch(/^Hello\n\n<kernelcode_orchestration>\n/);
    expect(wrapped).toContain(
      "/Applications/KernelCode.app/Contents/MacOS/kernelcode control",
    );
    expect(wrapped).toContain("kernelcode_orchestration");

    await f.manager.stopRun("lead");
    expect(f.manager.prompt("lead", "Hello")).toBe("Hello");
  });

  it("validates start before touching storage", async () => {
    const f = setup();
    await expect(f.manager.start("lead", ["opencode"], 2)).rejects.toThrow(
      "Wait for the lead's current turn to finish",
    );

    f.lead.busy = false;
    await expect(f.manager.start("lead", ["opencode"], 0)).rejects.toThrow(
      "Choose 1 to 4 workers",
    );
    await expect(f.manager.start("lead", [], 2)).rejects.toThrow(
      "Choose installed worker harnesses",
    );
    await expect(
      f.manager.start("lead", ["ghost" as never], 2),
    ).rejects.toThrow("Choose installed worker harnesses");
    expect(f.store.enable).not.toHaveBeenCalled();

    await f.start();
    f.lead.busy = false;
    await expect(f.manager.start("lead", ["opencode"], 2)).rejects.toThrow(
      "Stop the current run before starting another proposal",
    );
    expect(f.store.enable).toHaveBeenCalledTimes(1);
  });

  it("persists a deterministic dispatch lifecycle for one delegated task", async () => {
    const f = setup();
    const taskId = "00000000-0000-4000-8000-000000000001";
    const sessionId = "00000000-0000-4000-8000-000000000002";
    const dispatchId = "00000000-0000-4000-8000-000000000003";
    const uuids: `${string}-${string}-${string}-${string}-${string}`[] = [
      taskId,
      sessionId,
      dispatchId,
    ];
    const random = vi
      .spyOn(globalThis.crypto, "randomUUID")
      .mockImplementation(
        () => uuids.shift() ?? "00000000-0000-4000-8000-000000000000",
      );
    const saves: OrchestrationRun[] = [];
    const persist = f.store.save.getMockImplementation()!;
    f.store.save.mockImplementation(async (run) => {
      saves.push(structuredClone(run));
      await persist(run);
    });

    try {
      await f.start();
      await f.delegate(["src/a"]);
      await f.settled(() => expect(f.host.submit).toHaveBeenCalledOnce());
      const task = f.tasks()[0];
      f.completions.get(task.sessionId)!({
        status: "completed",
        text: "Done",
      });
      await f.settled(() => expect(f.tasks()[0].status).toBe("completed"));

      expect(
        saves.map((run) =>
          run.tasks[0] ? `${run.tasks[0].status}` : "no-task",
        ),
      ).toEqual([
        "no-task",
        "queued",
        "running",
        "running",
        "running",
        "completed",
      ]);
      expect(
        saves.flatMap((run) =>
          (run.dispatches ?? []).map(
            (dispatch) => `${dispatch.state}:${dispatch.stage}`,
          ),
        ),
      ).toEqual([
        "starting:accepted",
        "starting:session_prepared",
        "running:turn_submitted",
        "completed:settled",
      ]);
      expect(task.id).toBe(taskId);
      expect(task.sessionId).toBe(sessionId);
      expect(f.tasks()[0].lastDispatchId).toBe(dispatchId);
    } finally {
      random.mockRestore();
    }
  });

  it("times out an idle wait and returns the latest view", async () => {
    vi.useFakeTimers();
    const f = setup();
    await f.start();
    await f.delegate(["a"]);
    await vi.waitFor(() => expect(f.host.submit).toHaveBeenCalledOnce());

    const waiting = f.call("wait", { timeoutSeconds: 5 }) as Promise<{
      status: string;
      tasks: Array<{ status: string }>;
    }>;
    await vi.advanceTimersByTimeAsync(4_999);
    expect(vi.getTimerCount()).toBe(1);
    await vi.advanceTimersByTimeAsync(1);

    await expect(waiting).resolves.toMatchObject({
      status: "active",
      tasks: [{ status: "running" }],
    });
    expect(vi.getTimerCount()).toBe(0);
  });

  it("rejects an invalid wait timeout without leaving a timer", async () => {
    const f = setup();
    await f.start();
    for (const timeoutSeconds of [-1, 26, Number.NaN]) {
      await expect(f.call("wait", { timeoutSeconds })).rejects.toThrow(
        "timeoutSeconds must be 0 to 25",
      );
    }
    await expect(f.call("wait", { timeoutSeconds: "5" })).rejects.toThrow(
      "timeoutSeconds must be 0 to 25",
    );
  });

  it("pauses at the continuation limit instead of waking the lead again", async () => {
    const f = setup();
    await f.start();
    await f.delegate(["a"]);
    await f.settled(() => expect(f.host.submit).toHaveBeenCalledOnce());
    f.completions.get(f.tasks()[0].sessionId)!({
      status: "completed",
      text: "Ready for review",
    });
    await f.settled(() => expect(f.tasks()[0].status).toBe("completed"));

    f.manager.run("lead")!.continuations = 20;
    f.lead.busy = false;
    f.manager.sync();
    await f.settled(() => expect(f.manager.run("lead")!.status).toBe("paused"));

    expect(f.manager.run("lead")!.error).toContain("continuation limit");
    expect(f.tasks()[0].delivered).toBe(false);
    expect(f.host.submit).toHaveBeenCalledTimes(1);
  });

  it("notifies an idle lead when a scope violation blocks a worker", async () => {
    const f = setup();
    await f.start();
    await f.delegate(["src/a"]);
    await f.settled(() => expect(f.host.submit).toHaveBeenCalledOnce());
    const task = f.tasks()[0];

    f.lead.busy = false;
    f.manager.observe(task.sessionId, {
      type: "tool.started",
      callId: "outside",
      title: "Edit",
      preview: { kind: "write", path: "src/outside/file.ts" },
    });
    await f.settled(() => expect(f.tasks()[0].status).toBe("blocked"));
    await f.settled(() => expect(f.host.submit).toHaveBeenCalledTimes(2));

    expect(vi.mocked(f.host.submit).mock.calls[1][0]).toBe("lead");
    expect(vi.mocked(f.host.submit).mock.calls[1][1]).toContain(
      "reported a write outside its assignment",
    );
  });

  it("routes stopForSession to the lead, a worker, or null", async () => {
    const f = setup();
    expect(f.manager.stopForSession("missing")).toBeNull();

    await f.start();
    await f.delegate(["a"]);
    await f.settled(() => expect(f.tasks()[0].status).toBe("running"));
    const worker = f.tasks()[0];

    await f.manager.stopForSession(worker.sessionId);
    expect(f.tasks()[0].status).toBe("cancelled");
    expect(f.manager.run("lead")!.status).toBe("active");

    await f.manager.stopForSession("lead");
    expect(f.manager.run("lead")!.status).toBe("stopped");
    expect(f.manager.stopForSession("lead")).toBeNull();
  });

  it("accepts writes inside the assigned scope and the scratch directory", async () => {
    const f = setup();
    await f.start();
    await f.delegate(["src/a"]);
    await f.settled(() => expect(f.host.submit).toHaveBeenCalledOnce());
    const task = f.tasks()[0];

    f.manager.observe(task.sessionId, {
      type: "tool.started",
      callId: "inside",
      title: "Edit",
      preview: { kind: "write", path: "src/a/file.ts" },
    });
    f.manager.observe(task.sessionId, {
      type: "tool.updated",
      callId: "scratch",
      title: "Write",
      preview: { kind: "write", path: `${task.scratchDir}/tmp.txt` },
    });
    await f.settled(() => expect(f.store.resolvePath).toHaveBeenCalledTimes(2));

    expect(f.tasks()[0].status).toBe("running");
    expect(f.host.stop).not.toHaveBeenCalledWith(task.sessionId);
  });

  it("explains which checkout or session blocks a normal turn", async () => {
    const f = setup();
    await f.start();
    f.sessions.push({
      ...newSession("opencode", "/repo"),
      id: "other",
      busy: false,
    });
    expect(f.manager.submissionError("other")).toContain(
      "This checkout has an active orchestrator",
    );
    expect(f.manager.submissionError("lead")).toBeNull();

    await f.delegate(["a"]);
    await f.settled(() => expect(f.tasks()[0].status).toBe("running"));
    expect(f.manager.submissionError(f.tasks()[0].sessionId)).toContain(
      "This worker is managed by the orchestrator",
    );
    expect(f.manager.submissionError(f.tasks()[0].sessionId, true)).toBeNull();

    const paused = setup();
    paused.lead.busy = false;
    await paused.manager.startApproved("lead", "card", proposal());
    paused.completions.get("lead")!({
      status: "failed",
      text: "",
      error: "Lead interrupted",
    });
    await paused.settled(() =>
      expect(paused.manager.run("lead")!.status).toBe("paused"),
    );
    expect(paused.manager.submissionError("lead")).toContain(
      "Resume or stop orchestration",
    );
  });

  it("normalizes an active version 1 run as interrupted without shared workers", async () => {
    const f = setup();
    const task: OrchestrationTask = {
      id: "legacy-task",
      sessionId: "legacy-session",
      title: "Legacy",
      harness: "opencode",
      model: "opencode:test",
      prompt: "Finish",
      files: ["a"],
      scopes: ["/repo/a"],
      dependsOn: [],
      status: "running",
      accepted: false,
      result: "",
      delivered: true,
      activeDispatchId: "legacy-dispatch",
    };
    f.saved.set("lead", {
      version: 1,
      leadId: "lead",
      cwd: "/repo",
      status: "active",
      allowedHarnesses: ["opencode"],
      maxWorkers: 2,
      cli: "/bin/kernelcode",
      tasks: [task],
      dispatches: [
        {
          id: "legacy-dispatch",
          taskId: task.id,
          sessionId: task.sessionId,
          workspace: {
            id: "checkout:/repo",
            projectCwd: "/repo",
            checkoutCwd: "/repo",
            kind: "main",
          },
          state: "running",
          stage: "turn_submitted",
          startedAt: 1,
          updatedAt: 1,
        },
      ],
      continuations: 0,
      requests: {},
    });

    await f.manager.hydrate("lead");

    expect(f.manager.run("lead")).toMatchObject({
      version: 2,
      status: "paused",
      error:
        "Run interrupted while KernelCode was not running. Worker checkouts were retained; Resume will continue them.",
      lastPauseReason:
        "KernelCode stopped while the orchestration run was active.",
      dispatches: [
        expect.objectContaining({
          id: "legacy-dispatch",
          state: "interrupted",
        }),
      ],
    });
    expect(f.tasks()[0]).toMatchObject({
      status: "interrupted",
      workspacePolicy: "shared",
      delivered: true,
      accepted: false,
      activeDispatchId: undefined,
      lastDispatchId: "legacy-dispatch",
    });
    expect(f.tasks()[0].recoveryPrompt).toContain(
      "Continue the existing assignment",
    );
    expect(f.host.stop).toHaveBeenCalledWith("lead");
    expect(f.host.stop).toHaveBeenCalledWith("legacy-session");
    expect(f.store.disable).toHaveBeenCalledWith("lead");
  });
});
