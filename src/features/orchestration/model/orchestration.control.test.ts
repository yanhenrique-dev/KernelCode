import { describe, expect, it, vi } from "vitest";
import { shellPath } from "./orchestration";
import {
  installOrchestrationTestHooks,
  setup,
} from "../../../test/fixtures/orchestration";

installOrchestrationTestHooks();

describe("orchestration control", () => {
  it("persists dispatch authority and binds review to the completed attempt", async () => {
    const f = setup();
    await f.start();
    await f.delegate(["src/a"]);
    await f.settled(() => expect(f.host.submit).toHaveBeenCalledOnce());
    const task = f.tasks()[0];
    const dispatchId = task.activeDispatchId!;

    expect(dispatchId).toBeTruthy();
    await f.settled(() =>
      expect(f.saved.get("lead")?.dispatches).toContainEqual(
        expect.objectContaining({
          id: dispatchId,
          taskId: task.id,
          state: "running",
          stage: "turn_submitted",
        }),
      ),
    );
    f.completions.get(task.sessionId)!({
      status: "completed",
      text: "Done",
    });
    await f.settled(() => expect(f.tasks()[0].status).toBe("completed"));
    expect(f.tasks()[0]).toMatchObject({
      activeDispatchId: undefined,
      lastDispatchId: dispatchId,
    });
    expect(f.manager.run("lead")?.dispatches?.[0]).toMatchObject({
      id: dispatchId,
      state: "completed",
      stage: "settled",
      result: "Done",
    });
    await f.call("review", { taskId: task.id });
    expect(f.tasks()[0].acceptedDispatchId).toBe(dispatchId);
    expect(f.host.integrateWorker).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ id: task.id }),
    );
    expect(f.host.cleanupWorker).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ id: task.id }),
      false,
    );
    expect(f.tasks()[0].workspace).toBeUndefined();
    expect(f.manager.run("lead")?.dispatches?.[0].stage).toBe("cleaned");
  });

  it("deduplicates command retries and rejects foreign tasks or unapproved harnesses", async () => {
    const f = setup();
    await f.start();
    const input = {
      title: "A",
      prompt: "Implement",
      harness: "opencode",
      files: ["a"],
    };
    const first = await f.call("delegate", input, "same");
    expect(await f.call("delegate", input, "same")).toEqual(first);
    expect(f.tasks()).toHaveLength(1);
    await expect(
      f.call("delegate", { ...input, title: "B" }, "same"),
    ).rejects.toThrow("different input");
    await expect(f.call("get", { taskId: "foreign" })).rejects.toThrow(
      "does not belong",
    );
  });

  it("rejects conflicting reuse of an in-flight request ID", async () => {
    const f = setup();
    await f.start();
    let release!: (paths: string[]) => void;
    f.store.scopes.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    const input = {
      title: "A",
      prompt: "Implement",
      harness: "opencode",
      files: ["a"],
    };
    const pending = f.call("delegate", input, "pending");
    await f.settled(() => expect(f.store.scopes).toHaveBeenCalled());
    await expect(
      f.call("delegate", { ...input, files: ["b"] }, "pending"),
    ).rejects.toThrow("different input");
    release(["/repo/a"]);
    await pending;
    expect(f.tasks()).toHaveLength(1);
  });

  it("returns worker output to an idle lead once", async () => {
    const f = setup();
    await f.start();
    await f.delegate(["a"]);
    await f.settled(() => expect(f.host.submit).toHaveBeenCalledTimes(1));
    f.lead.busy = false;
    f.completions.get(f.tasks()[0].sessionId)!({
      status: "completed",
      text: "Tests pass",
    });
    await f.settled(() => expect(f.host.submit).toHaveBeenCalledTimes(2));
    expect(vi.mocked(f.host.submit).mock.calls[1][0]).toBe("lead");
    expect(vi.mocked(f.host.submit).mock.calls[1][1]).toContain("Tests pass");
    f.manager.sync();
    expect(f.host.submit).toHaveBeenCalledTimes(2);
  });

  it("does not claim a turn or run is successful before review", async () => {
    const f = setup();
    await f.start();
    await f.delegate(["a"]);
    await expect(f.call("finish")).rejects.toThrow("Review all");
    await f.settled(() => expect(f.host.submit).toHaveBeenCalledTimes(1));
    f.completions.get(f.tasks()[0].sessionId)!({
      status: "failed",
      text: "Partial edits",
      error: "Provider crashed",
    });
    await f.settled(() => expect(f.tasks()[0].status).toBe("failed"));
    await expect(f.call("review", { taskId: f.tasks()[0].id })).rejects.toThrow(
      "Only a completed",
    );
  });

  it("names the way out of a run that cannot finish yet", async () => {
    const f = setup();
    await f.start();
    await f.delegate(["a"]);
    await f.settled(() => expect(f.host.submit).toHaveBeenCalledTimes(1));
    f.completions.get(f.tasks()[0].sessionId)!({
      status: "failed",
      text: "",
      error: "Provider crashed",
    });
    await f.settled(() => expect(f.tasks()[0].status).toBe("failed"));
    // A failed task can never be reviewed, so both exits must be spelled out.
    await expect(f.call("review", { taskId: f.tasks()[0].id })).rejects.toThrow(
      /message.*cancel/,
    );
    await expect(f.call("finish")).rejects.toThrow(/Task \(failed\)/);
    await expect(f.call("finish")).rejects.toThrow(/message.*cancel/);
    await f.call("cancel", { taskId: f.tasks()[0].id });
    expect(await f.call("finish")).toEqual({ finished: true });
  });

  it("rejects mistyped fields instead of silently dropping them", async () => {
    const f = setup();
    await f.start();
    // Silently ignoring depends_on would race two workers over one file.
    await expect(
      f.delegate(["a"], { depends_on: [], modelId: "opencode:test" }),
    ).rejects.toThrow("Unknown delegate fields: depends_on, modelId");
    await expect(f.call("finish", { taskId: "x" })).rejects.toThrow(
      "finish takes no input",
    );
    await expect(f.call("wait", { timeout: 5 })).rejects.toThrow(
      "wait accepts: timeoutSeconds",
    );
    expect(f.tasks()).toHaveLength(0);
  });

  it("points a bad delegate at the values list would have returned", async () => {
    const f = setup();
    await f.start();
    await expect(
      f.delegate(["a"], { harness: "opencode" }),
    ).resolves.toBeTruthy();
    await expect(
      f.delegate(["a"], { model: "opencode:ghost" }),
    ).rejects.toThrow(
      "Choose a model ID returned by list for opencode: opencode:test.",
    );
    await expect(f.delegate([], {})).rejects.toThrow("at least one file");
    await expect(
      f.call("delegate", {
        title: "T",
        prompt: "P",
        harness: "opencode",
        files: ["a"],
        dependsOn: ["nope"],
      }),
    ).rejects.toThrow("unknown or cancelled: nope");
  });

  it("keeps the retry ledger free of inherited object keys", async () => {
    const f = setup();
    await f.start();
    const first = await f.call(
      "delegate",
      {
        title: "A",
        prompt: "Implement",
        harness: "opencode",
        files: ["a"],
      },
      "constructor",
    );
    expect(first).toHaveProperty("taskId");
  });

  it("quotes the control path only when the shell needs it", () => {
    expect(
      shellPath("/Applications/KernelCode.app/Contents/MacOS/kernelcode"),
    ).toBe("/Applications/KernelCode.app/Contents/MacOS/kernelcode");
    expect(shellPath("/Users/a b/KernelCode")).toBe("'/Users/a b/KernelCode'");
    expect(shellPath("C:/Program Files/KernelCode/kernelcode.exe")).toBe(
      '"C:/Program Files/KernelCode/kernelcode.exe"',
    );
    expect(shellPath("C:\\Tools\\kernelcode.exe")).toBe(
      "C:\\Tools\\kernelcode.exe",
    );
    // A backslash escapes in a POSIX shell, so bare would rewrite the path.
    expect(shellPath("/Users/a\\b/KernelCode")).toBe("'/Users/a\\b/KernelCode'");
    expect(shellPath("/Users/it's/KernelCode")).toBe(
      "'/Users/it'\\''s/KernelCode'",
    );
  });

  it("treats an action named after an Object member as unknown", async () => {
    const f = setup();
    await f.start();
    for (const action of ["constructor", "toString", "__proto__"])
      await expect(f.call(action)).rejects.toThrow(
        `Unknown action "${action}"`,
      );
  });

  it("routes a blocked agent to the lead instead of the user", async () => {
    const f = setup();
    await f.start();
    await f.delegate(["a"]);
    await f.settled(() => expect(f.host.submit).toHaveBeenCalledTimes(1));
    const worker = f.sessions.find(
      (session) => session.id === f.tasks()[0].sessionId,
    )!;
    worker.blocks = [
      {
        id: "ask",
        role: "approval",
        text: "rm -rf build",
        approval: { requestId: 7 },
      },
    ];
    const view = (await f.call("get", { taskId: f.tasks()[0].id })) as {
      needsInput?: { kind: string; requestId: number };
    };
    expect(view.needsInput).toMatchObject({ kind: "approval", requestId: 7 });
    // A stale or invented requestId must never decide a live prompt.
    await expect(
      f.call("respond", {
        taskId: f.tasks()[0].id,
        requestId: 6,
        decision: "allow",
      }),
    ).rejects.toThrow("Stale requestId");
    await expect(
      f.call("respond", {
        taskId: f.tasks()[0].id,
        requestId: 7,
        decision: "maybe",
      }),
    ).rejects.toThrow('decision must be "allow", "always" or "deny"');
    await f.call("respond", {
      taskId: f.tasks()[0].id,
      requestId: 7,
      decision: "deny",
    });
    expect(f.host.respondApproval).toHaveBeenCalledWith(worker.id, 7, "deny");
  });

  it("returns from wait immediately when a worker already needs input", async () => {
    vi.useFakeTimers();
    const f = setup();
    await f.start();
    await f.delegate(["a"]);
    await vi.waitFor(() => expect(f.host.submit).toHaveBeenCalledTimes(1));
    const worker = f.sessions.find(
      (session) => session.id === f.tasks()[0].sessionId,
    )!;
    worker.blocks = [
      {
        id: "ask",
        role: "approval",
        text: "Run the check",
        approval: { requestId: 7 },
      },
    ];

    const waiting = f.call("wait", { timeoutSeconds: 20 }) as Promise<{
      tasks: Array<{ needsInput?: { kind: string; requestId: number } }>;
    }>;
    expect(vi.getTimerCount()).toBe(0);
    expect((await waiting).tasks[0].needsInput).toMatchObject({
      kind: "approval",
      requestId: 7,
    });
  });

  it("wakes an active wait as soon as a worker needs input", async () => {
    vi.useFakeTimers();
    const f = setup();
    await f.start();
    await f.delegate(["a"]);
    await vi.waitFor(() => expect(f.host.submit).toHaveBeenCalledTimes(1));
    const worker = f.sessions.find(
      (session) => session.id === f.tasks()[0].sessionId,
    )!;

    const waiting = f.call("wait", { timeoutSeconds: 20 }) as Promise<{
      tasks: Array<{ needsInput?: { kind: string; requestId: number } }>;
    }>;
    expect(vi.getTimerCount()).toBe(1);
    worker.blocks = [
      {
        id: "ask",
        role: "approval",
        text: "Run the check",
        approval: { requestId: 8 },
      },
    ];
    f.manager.sync();

    expect((await waiting).tasks[0].needsInput).toMatchObject({
      kind: "approval",
      requestId: 8,
    });
    expect(vi.getTimerCount()).toBe(0);
  });

  it("validates the lead's answer against the agent's own question", async () => {
    const f = setup();
    await f.start();
    await f.delegate(["a"]);
    await f.settled(() => expect(f.host.submit).toHaveBeenCalledTimes(1));
    const worker = f.sessions.find(
      (session) => session.id === f.tasks()[0].sessionId,
    )!;
    worker.pendingQuestion = {
      requestId: 9,
      title: "Pick a check",
      questions: [
        {
          id: "check",
          prompt: "Which check?",
          multiSelect: false,
          allowCustom: false,
          options: [{ id: "unit", label: "Unit" }],
        },
      ],
    };
    const taskId = f.tasks()[0].id;
    await expect(
      f.call("answer", { taskId, requestId: 9, answers: { check: ["e2e"] } }),
    ).rejects.toThrow("Unknown option");
    await expect(
      f.call("answer", { taskId, requestId: 9, answers: { nope: ["unit"] } }),
    ).rejects.toThrow("Unknown question");
    await f.call("answer", {
      taskId,
      requestId: 9,
      answers: { check: ["unit"] },
    });
    expect(f.host.answerQuestion).toHaveBeenCalledWith(worker.id, 9, {
      kind: "answered",
      answers: { check: ["unit"] },
    });
  });

  it("steers a running agent and refuses one that is not", async () => {
    const f = setup();
    await f.start();
    await f.delegate(["a"]);
    await f.settled(() => expect(f.host.submit).toHaveBeenCalledOnce());
    await f.settled(() => expect(f.tasks()[0].status).toBe("running"));
    const task = f.tasks()[0];
    await f.call("steer", { taskId: task.id, text: "Use the existing helper" });
    expect(f.host.steer).toHaveBeenCalledWith(
      task.sessionId,
      "Use the existing helper",
    );
    // Steering must not end the turn, so the agent keeps its work.
    expect(f.tasks()[0].status).toBe("running");
    expect(f.host.stop).not.toHaveBeenCalledWith(task.sessionId);
    // A stopped agent takes a fresh turn instead, and the error says so.
    f.completions.get(task.sessionId)!({
      status: "completed",
      text: "Done",
    });
    await f.settled(() => expect(f.tasks()[0].status).toBe("completed"));
    await expect(
      f.call("steer", { taskId: task.id, text: "Too late" }),
    ).rejects.toThrow(/Only a running agent can be steered.*message/s);
  });
});
