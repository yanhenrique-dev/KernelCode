import { describe, expect, it, vi } from "vitest";
import { newSession } from "../../sessions/model/session";
import { Orchestrator } from "./orchestration";
import {
  installOrchestrationTestHooks,
  proposal,
  setup,
} from "../../../test/fixtures/orchestration";

installOrchestrationTestHooks();

describe("orchestration lifecycle", () => {
  it("stops and forgets a deleted lead without persisting it again", async () => {
    const f = setup();
    await f.start();
    await f.delegate(["src"]);
    await f.settled(() => expect(f.tasks()[0].status).toBe("running"));
    const task = f.tasks()[0];
    const remove = vi.fn(async () => {
      expect(f.lead.busy).toBe(false);
      expect(f.manager.run("lead")?.status).toBe("stopped");
      f.saved.delete("lead");
    });
    await f.manager.deleteSession("lead", remove);
    expect(remove).toHaveBeenCalledOnce();
    expect(f.host.stop).toHaveBeenCalledWith(task.sessionId);
    expect(f.manager.snapshot()).toEqual([]);
    f.store.save.mockClear();
    f.completions.get(task.sessionId)?.({
      status: "completed",
      text: "Late result",
    });
    await f.manager.hydrate("lead");
    f.manager.sync();
    await Promise.resolve();
    expect(f.manager.snapshot()).toEqual([]);
    expect(f.store.save).not.toHaveBeenCalled();
  });

  it("reloads a deleted worker's pruned run and preserves state if deletion fails", async () => {
    const f = setup();
    await f.start();
    await f.delegate(["src"]);
    await f.settled(() => expect(f.tasks()[0].status).toBe("running"));
    const task = f.tasks()[0];
    await expect(
      f.manager.deleteSession(task.sessionId, async () => {
        throw new Error("Delete failed");
      }),
    ).rejects.toThrow("Delete failed");
    expect(f.tasks()).toHaveLength(1);
    expect(f.manager.run("lead")?.status).toBe("stopped");
    await f.manager.deleteSession(task.sessionId, async () => {
      f.saved.set("lead", { ...f.saved.get("lead")!, tasks: [], requests: {} });
      f.store.save.mockClear();
    });
    expect(f.tasks()).toEqual([]);
    expect(f.manager.forSession(task.sessionId)).toBeUndefined();
    expect(f.store.save).not.toHaveBeenCalled();
  });

  it("starts exactly the approved assignments and preserves forward dependencies", async () => {
    const f = setup();
    f.lead.busy = false;
    const card = proposal();
    card.tasks[1].modelSettings = { reasoningEffort: "xhigh" };
    expect(f.host.submit).not.toHaveBeenCalled();
    await f.manager.startApproved("lead", "card", card);
    await f.settled(() =>
      expect(f.host.createWorker).toHaveBeenCalledTimes(1),
    );
    expect(f.tasks().map((task) => task.status)).toEqual(["queued", "running"]);
    expect(f.tasks()[0].prompt).toBe("User edited instructions");
    expect(f.tasks()[0].dependsOn).toEqual([f.tasks()[1].id]);
    expect(f.tasks()[1].modelSettings).toEqual({
      reasoningEffort: "xhigh",
    });
    expect(f.host.createWorker).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        modelSettings: { reasoningEffort: "xhigh" },
      }),
    );
    expect(f.manager.run("lead")?.proposalId).toBe("card");
    expect(f.saved.get("lead")?.tasks).toHaveLength(2);
    const workerPrompt = vi
      .mocked(f.host.submit)
      .mock.calls.find(
        ([id, prompt]) =>
          id !== "lead" && String(prompt).includes("<kernelcode_assignment>"),
      )?.[1];
    expect(workerPrompt).toContain("Define the types");
    expect(workerPrompt).toContain("<kernelcode_assignment>");
    expect(
      vi.mocked(f.host.submit).mock.calls.find(([id]) => id === "lead")?.[1],
    ).toContain("do not delegate duplicates");
    expect(
      vi.mocked(f.host.submit).mock.calls.find(([id]) => id === "lead")?.[1],
    ).toContain('"modelSettings":{"reasoningEffort":"xhigh"}');
  });

  it("names the conversation that blocks a paused run from resuming", async () => {
    const f = setup();
    f.lead.busy = false;
    await f.manager.startApproved("lead", "card", proposal());
    f.completions.get("lead")!({
      status: "failed",
      text: "",
      error: "Lead interrupted",
    });
    await f.settled(() =>
      expect(f.manager.run("lead")?.status).toBe("paused"),
    );
    await f.settled(() =>
      expect(
        f
          .tasks()
          .every(
            (task) => task.status !== "running" && task.status !== "cancelling",
          ),
      ).toBe(true),
    );
    f.sessions.push({
      ...newSession("opencode", "/repo"),
      id: "investigation",
      title: "Investigating the failure",
      busy: true,
    });

    expect(f.manager.resumeBlocker("lead")?.id).toBe("investigation");
    await expect(f.manager.start("lead", ["opencode"], 2)).rejects.toThrow(
      '"Investigating the failure" is still running in this checkout. Stop it before resuming orchestration.',
    );
  });

  it("checks the new checkout rather than a stopped run's old checkout", async () => {
    const f = setup();
    await f.start();
    await f.manager.stopRun("lead");
    f.lead.worktreeCwd = "/repo-worktrees/new";
    f.sessions.push({
      ...newSession("opencode", "/repo"),
      id: "old-checkout-work",
      title: "Old checkout work",
      busy: true,
    });

    await f.manager.start("lead", ["opencode"], 2);

    expect(f.manager.run("lead")?.workspace?.checkoutCwd).toBe(
      "/repo-worktrees/new",
    );
  });

  it("requires a ready proposal and enforces the exact model pool for later CLI calls", async () => {
    const f = setup();
    f.lead.busy = false;
    await expect(
      f.manager.startApproved("lead", "card", {
        ...proposal(),
        status: "planning",
      }),
    ).rejects.toThrow("completed proposal");
    f.host.choices = () => [
      {
        harness: "opencode",
        models: [
          { id: "opencode:test", name: "Test" },
          { id: "opencode:extra", name: "Unselected" },
        ],
      },
    ];
    await f.manager.startApproved("lead", "card", proposal());
    const result = (await f.call("list")) as {
      harnesses: { models: { id: string }[] }[];
    };
    expect(result.harnesses[0].models.map((model) => model.id)).toEqual([
      "opencode:test",
    ]);
    await expect(
      f.delegate(["extra"], { model: "opencode:extra" }),
    ).rejects.toThrow("model ID returned by list");
  });

  it("does not duplicate work when confirmation is repeated", async () => {
    const f = setup();
    f.lead.busy = false;
    const results = await Promise.allSettled([
      f.manager.startApproved("lead", "card", proposal()),
      f.manager.startApproved("lead", "card", proposal()),
    ]);
    expect(
      results.filter((result) => result.status === "fulfilled"),
    ).toHaveLength(1);
    expect(f.store.enable).toHaveBeenCalledTimes(1);
    expect(f.tasks()).toHaveLength(2);
  });

  it("ignores unavailable unused catalog models but blocks an unavailable assignment", async () => {
    const f = setup();
    f.lead.busy = false;
    const card = proposal();
    card.settings.choices.push({
      harness: "opencode",
      model: "opencode:removed",
      name: "Removed",
    });
    await f.manager.startApproved("lead", "card", card);
    expect(f.manager.run("lead")?.allowedHarnesses).toEqual(["opencode"]);
    expect(f.manager.run("lead")?.allowedModels).toEqual(
      proposal().settings.choices,
    );

    const unavailable = setup();
    unavailable.lead.busy = false;
    card.tasks[0] = {
      ...card.tasks[0],
      harness: "opencode",
      model: "opencode:removed",
    };
    await expect(
      unavailable.manager.startApproved("lead", "card", card),
    ).rejects.toThrow("An assigned model is no longer available");
    expect(unavailable.store.enable).not.toHaveBeenCalled();
    expect(unavailable.host.submit).not.toHaveBeenCalled();
  });

  it("persists a delegation and its retry receipt in the same snapshot", async () => {
    const f = setup();
    await f.start();
    const input = {
      title: "A",
      prompt: "Implement",
      harness: "opencode",
      files: ["a"],
    };
    await f.call("delegate", input, "durable");
    const firstTaskSave = f.store.save.mock.calls.find(
      ([run]) => run.tasks.length === 1,
    )![0];
    expect(firstTaskSave.requests.durable.result).toMatchObject({
      taskId: firstTaskSave.tasks[0].id,
    });
    const restored = new Orchestrator(f.store);
    restored.bind(f.host);
    await restored.hydrate("lead");
    expect(await restored.handle("lead", "durable", "delegate", input)).toEqual(
      firstTaskSave.requests.durable.result,
    );
    expect(restored.run("lead")!.tasks).toHaveLength(1);
  });

  it("keeps a paused run inspectable and automatically continues interrupted work on Resume", async () => {
    const f = setup();
    f.lead.busy = false;
    await f.manager.startApproved("lead", "card", proposal());
    await f.settled(() => expect(f.host.createWorker).toHaveBeenCalledOnce());
    const interrupted = f.tasks().find((task) => task.title === "Types")!;
    const queued = f.tasks().find((task) => task.title === "UI")!;
    f.completions.get("lead")!({
      status: "failed",
      text: "",
      error: "Lead provider disconnected",
    });
    await f.settled(() =>
      expect(f.manager.run("lead")?.status).toBe("paused"),
    );
    await f.settled(() =>
      expect(f.tasks().find((task) => task.id === interrupted.id)?.status).toBe(
        "interrupted",
      ),
    );
    const pausedTask = f.tasks().find((task) => task.id === interrupted.id)!;
    expect(pausedTask.status).toBe("interrupted");
    expect(queued.status).toBe("queued");
    const reason = f.manager.run("lead")!.error;
    expect(await f.call("list")).toMatchObject({
      run: { status: "paused", error: reason },
    });
    expect(await f.call("get", { taskId: interrupted.id })).toMatchObject({
      runStatus: "paused",
      error: reason,
    });
    // A paused wait returns immediately despite queued validation.
    expect(await f.call("wait", { timeoutSeconds: 25 })).toMatchObject({
      status: "paused",
      recovery: expect.stringContaining(
        "Do not retry mutations or keep polling",
      ),
    });
    await expect(
      f.call("message", { taskId: interrupted.id, text: "Continue" }),
    ).rejects.toThrow("click Resume");
    await expect(f.call("finish")).rejects.toThrow(reason);
    const submitsBeforeResume = vi.mocked(f.host.submit).mock.calls.length;
    await f.manager.start("lead", ["opencode"], 2);
    await f.settled(() =>
      expect(vi.mocked(f.host.submit).mock.calls.length).toBeGreaterThan(
        submitsBeforeResume,
      ),
    );
    expect(f.manager.run("lead")!.lastPauseReason).toBe(reason);
    expect(f.tasks().find((task) => task.id === interrupted.id)?.status).toBe(
      "running",
    );
    expect(f.tasks().find((task) => task.id === queued.id)?.status).toBe(
      "queued",
    );
    const resumed = vi
      .mocked(f.host.submit)
      .mock.calls.slice(submitsBeforeResume)
      .find(([id]) => id === interrupted.sessionId);
    expect(resumed?.[1]).toContain("Continue the existing assignment");
    expect(resumed?.[1]).toContain("retained worker checkout");
    await f.manager.stopRun("lead");
  });

  it("stops queued work and suppresses lead continuation on stop", async () => {
    const f = setup();
    await f.start();
    await f.delegate(["a"]);
    await f.delegate(["a"]);
    await f.settled(() => expect(f.host.submit).toHaveBeenCalledTimes(1));
    const done = f.completions.get(f.tasks()[0].sessionId)!;
    await f.manager.stopRun("lead");
    done({ status: "completed", text: "late output" });
    f.lead.busy = false;
    f.manager.sync();
    expect(f.tasks().map((task) => task.status)).toEqual([
      "cancelled",
      "cancelled",
    ]);
    expect(f.manager.run("lead")!.status).toBe("stopped");
    expect(f.store.disable).toHaveBeenCalledWith("lead");
    expect(f.host.submit).toHaveBeenCalledTimes(1);
  });

  it("stops the agents whenever the lead stops supervising", async () => {
    const f = setup();
    f.lead.busy = false;
    await f.manager.startApproved("lead", "card", proposal());
    await f.settled(() =>
      expect(f.host.createWorker).toHaveBeenCalledTimes(1),
    );
    const running = f.tasks().find((task) => task.title === "Types")!;
    expect(running.status).toBe("running");
    // The lead's turn dies. Its agents must not carry on without supervision.
    f.completions.get("lead")!({
      status: "failed",
      text: "",
      error: "Provider crashed",
    });
    await f.settled(() =>
      expect(f.manager.run("lead")!.status).toBe("paused"),
    );
    await f.settled(() =>
      expect(f.tasks().find((task) => task.title === "Types")!.status).toBe(
        "interrupted",
      ),
    );
    expect(f.host.stop).toHaveBeenCalledWith(running.sessionId);
    // Queued work is untouched, so resuming picks it up intact.
    expect(f.tasks().find((task) => task.title === "UI")!.status).toBe(
      "queued",
    );
  });

  it("blocks ordinary sessions while a run owns their checkout", async () => {
    const f = setup();
    await f.start();
    f.sessions.push({
      ...newSession("opencode", "/repo"),
      id: "other",
      busy: false,
    });
    expect(f.manager.submissionError("other")).toContain("active orchestrator");
    expect(f.manager.submissionError("lead")).toBeNull();
  });
});
