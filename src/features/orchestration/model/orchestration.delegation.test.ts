import { describe, expect, it, vi } from "vitest";
import { orchestrationPathKey, scopesOverlap } from "./orchestration";
import { normalizeOrchestrationRun } from "./orchestrationState";
import { previewFromToolPart } from "../../../integrations/harness/providers/opencode/opencodeProtocol";
import {
  installOrchestrationTestHooks,
  proposal,
  setup,
} from "../../../test/fixtures/orchestration";

installOrchestrationTestHooks();

describe("orchestration delegation", () => {
  it("never launches a partial plan when one assignment has invalid scopes", async () => {
    const f = setup();
    f.lead.busy = false;
    f.store.scopes.mockRejectedValueOnce(new Error("Scope escapes project"));
    await expect(
      f.manager.startApproved("lead", "card", proposal()),
    ).rejects.toThrow("Scope escapes");
    expect(f.store.enable).not.toHaveBeenCalled();
    expect(f.host.submit).not.toHaveBeenCalled();
  });

  it("treats directory scopes as overlapping only at path boundaries", () => {
    expect(scopesOverlap(["/repo/src"], ["/repo/src/file.ts"])).toBe(true);
    expect(scopesOverlap(["/repo/src"], ["/repo/src2/file.ts"])).toBe(false);
    expect(scopesOverlap(["/repo"], ["/repo/anything"])).toBe(true);
    expect(scopesOverlap(["/"], ["/repo/anything"])).toBe(true);
  });

  it("compares Windows canonical and provider paths as the same scope", () => {
    expect(orchestrationPathKey("\\\\?\\D:\\Projects\\Repo\\src")).toBe(
      "d:/projects/repo/src",
    );
    expect(orchestrationPathKey("\\\\?\\UNC\\Server\\Share\\Repo\\src")).toBe(
      "//server/share/repo/src",
    );
    expect(
      scopesOverlap(
        ["//?/d:/projects/repo/src"],
        ["D:/Projects/Repo/src/file.ts"],
      ),
    ).toBe(true);
    expect(scopesOverlap(["//?/d:/"], ["D:/Projects/Repo"])).toBe(true);
  });

  it("preserves case for POSIX checkout and scope identities", () => {
    expect(orchestrationPathKey("/repo/Foo")).toBe("/repo/Foo");
    expect(scopesOverlap(["/repo/Foo"], ["/repo/foo/file.ts"])).toBe(false);
  });

  it("records the selected worktree separately from the project identity", async () => {
    const f = setup();
    f.lead.worktreeCwd = "/repo-worktrees/feature";
    f.lead.branch = "feature";
    f.store.scopes.mockImplementation(async (cwd: string, files: string[]) =>
      files.map((file) => (file === "." ? cwd : `${cwd}/${file}`)),
    );

    await f.start();

    expect(f.manager.run("lead")).toMatchObject({
      version: 2,
      cwd: "/repo",
      workspace: {
        projectCwd: "/repo",
        checkoutCwd: "/repo-worktrees/feature",
        kind: "worktree",
        branch: "feature",
      },
    });
    expect(f.store.enable).toHaveBeenCalledWith(
      "lead",
      "/repo-worktrees/feature",
    );
    await f.delegate(["src/a"]);
    await vi.waitFor(() => expect(f.tasks()[0].status).toBe("running"));
    expect(f.tasks()[0].scopes).toEqual(["/repo-worktrees/feature/src/a"]);
    expect(f.manager.run("lead")?.dispatches?.[0].workspace).toMatchObject({
      projectCwd: "/repo",
      checkoutCwd: "/repo-worktrees/feature",
    });
  });

  it("starts an approved proposal only in the checkout it inspected", async () => {
    const f = setup();
    f.lead.busy = false;
    f.lead.worktreeCwd = "/repo-worktrees/feature";
    const card = {
      ...proposal(),
      checkoutCwd: "/repo-worktrees/feature",
    };
    f.store.scopes.mockImplementation(async (cwd: string, files: string[]) =>
      files.map((file) => (file === "." ? cwd : `${cwd}/${file}`)),
    );

    await f.manager.startApproved("lead", "card", card);
    expect(f.manager.run("lead")?.workspace?.checkoutCwd).toBe(
      "/repo-worktrees/feature",
    );

    const moved = setup();
    moved.lead.busy = false;
    moved.lead.worktreeCwd = "/repo-worktrees/other";
    await expect(
      moved.manager.startApproved("lead", "card", card),
    ).rejects.toThrow("proposal's checkout");

    const switched = setup();
    switched.lead.busy = false;
    switched.lead.worktreeCwd = "/repo-worktrees/feature";
    switched.store.scopes.mockImplementation(
      async (cwd: string, files: string[]) => {
        switched.lead.worktreeCwd = "/repo-worktrees/other";
        return files.map((file) => `${cwd}/${file}`);
      },
    );
    await expect(
      switched.manager.startApproved("lead", "card", card),
    ).rejects.toThrow("proposal's checkout");
    expect(switched.store.enable).not.toHaveBeenCalled();
  });

  it("runs disjoint workers concurrently and queues overlap", async () => {
    const f = setup();
    await f.start();
    await f.delegate(["src/a"]);
    await f.delegate(["src/b"]);
    await f.delegate(["src/a/file.ts"]);
    await f.settled(() => expect(f.host.submit).toHaveBeenCalledTimes(2));
    expect(f.tasks().map((task) => task.status)).toEqual([
      "running",
      "running",
      "queued",
    ]);
    f.completions.get(f.tasks()[0].sessionId)!({
      status: "completed",
      text: "Implemented A",
    });
    await f.settled(() => expect(f.tasks()[2].status).toBe("running"));
    expect(f.tasks()[0].accepted).toBe(false);
  });

  it("keeps a dependency queued until the lead accepts the upstream result", async () => {
    const f = setup();
    await f.start();
    await f.delegate(["src/types.ts"]);
    await f.settled(() => expect(f.host.submit).toHaveBeenCalledTimes(1));
    const upstream = f.tasks()[0];
    await f.delegate(["src/ui"], { dependsOn: [upstream.id] });
    f.completions.get(upstream.sessionId)!({
      status: "completed",
      text: "Types ready",
    });
    await f.settled(() => expect(f.tasks()[0].status).toBe("completed"));
    expect(f.tasks()[1].status).toBe("queued");
    await f.call("review", { taskId: upstream.id });
    await f.settled(() => expect(f.tasks()[1].status).toBe("running"));
  });

  it("blocks only the worker that escapes its scope and allows an explicit re-scope", async () => {
    const f = setup();
    await f.start();
    await f.delegate(["src/a"]);
    await f.delegate(["src/c"]);
    await f.settled(() => expect(f.host.submit).toHaveBeenCalledTimes(2));
    const offender = f.tasks()[0];
    const independent = f.tasks()[1];
    f.manager.observe(f.tasks()[0].sessionId, {
      type: "tool.started",
      callId: "edit",
      title: "Edit",
      preview: { kind: "write", path: "src/a/../b/file.ts" },
    });
    await f.settled(() => expect(f.tasks()[0].status).toBe("blocked"));
    expect(f.tasks()[0].error).toContain("outside its assignment");
    expect(f.tasks()[1].status).toBe("running");
    expect(f.manager.run("lead")!.status).toBe("active");
    expect(f.manager.run("lead")!.error).toBeUndefined();
    expect(f.host.stop).toHaveBeenCalledWith(offender.sessionId);
    expect(f.host.stop).not.toHaveBeenCalledWith(independent.sessionId);

    await f.call("retry", {
      taskId: offender.id,
      text: "The additional file is required; continue carefully.",
      files: ["src/a", "src/b"],
    });
    await f.settled(() => expect(f.tasks()[0].status).toBe("running"));
    expect(f.tasks()[0].files).toEqual(["src/a", "src/b"]);
    expect(f.tasks()[0].scopes).toEqual(["/repo/src/a", "/repo/src/b"]);
  });

  it("migrates an old global scope pause into one blocked task and resumable collateral work", async () => {
    const f = setup();
    await f.start();
    await f.delegate(["src/a"], { title: "Offender" });
    await f.delegate(["src/b"], { title: "Independent" });
    await f.settled(() =>
      expect(f.tasks().every((task) => task.activeDispatchId)).toBe(true),
    );
    const current = structuredClone(f.manager.run("lead")!);
    const reason =
      "Offender reported a write outside its assignment: /outside. Review the shared files before resuming.";
    const legacy = {
      ...current,
      status: "paused" as const,
      error: reason,
      tasks: current.tasks.map((task) => ({
        ...task,
        status: "failed" as const,
        error: reason,
        lastDispatchId: task.activeDispatchId,
        activeDispatchId: undefined,
      })),
      dispatches: current.dispatches?.map((dispatch) => ({
        ...dispatch,
        state: "failed" as const,
        error: reason,
      })),
    };

    const migrated = normalizeOrchestrationRun(legacy);

    expect(migrated.tasks.map((task) => task.status)).toEqual([
      "blocked",
      "interrupted",
    ]);
    expect(migrated.tasks.map((task) => task.delivered)).toEqual([false, true]);
    expect(migrated.dispatches?.map((dispatch) => dispatch.state)).toEqual([
      "blocked",
      "interrupted",
    ]);
    await f.manager.stopRun("lead");
  });

  it("allows OpenCode scratch writes only in that worker's private directory", async () => {
    const f = setup();
    await f.start();
    await f.delegate(["brief.py"]);
    await f.delegate(["commands.py"]);
    await f.settled(() => expect(f.host.submit).toHaveBeenCalledTimes(2));
    const [worker, other] = f.tasks();
    const write = (path: string) => ({
      type: "tool.updated" as const,
      callId: path,
      title: "Write",
      status: "running",
      preview: previewFromToolPart({
        id: path,
        type: "tool",
        tool: "write",
        state: {
          status: "running",
          input: { filePath: path, content: "test" },
        },
      }),
    });
    expect(vi.mocked(f.host.submit).mock.calls[0][1]).toContain(
      worker.scratchDir,
    );
    f.store.resolvePath.mockImplementation(async (path) =>
      path.replace(/^\/var\//, "/private/var/"),
    );
    f.manager.observe(
      worker.sessionId,
      write(`${worker.scratchDir!.replace("/private", "")}/helper.py`),
    );
    f.manager.observe(worker.sessionId, write("brief.py"));
    await f.settled(() =>
      expect(f.store.resolvePath).toHaveBeenCalledTimes(2),
    );
    expect(f.manager.run("lead")!.status).toBe("active");
    expect(f.tasks().every((task) => task.status === "running")).toBe(true);
    f.manager.observe(worker.sessionId, write(`${other.scratchDir}/helper.py`));
    await f.settled(() =>
      expect(f.tasks().map((task) => task.status)).toEqual([
        "blocked",
        "running",
      ]),
    );
    expect(f.tasks()[0].error).toContain("outside its assignment");
    expect(f.manager.run("lead")!.status).toBe("active");
  });

  it("does not allow scratch symlinks to escape into another assignment", async () => {
    const f = setup();
    await f.start();
    await f.delegate(["brief.py"]);
    await f.settled(() => expect(f.host.submit).toHaveBeenCalledOnce());
    const task = f.tasks()[0];
    f.store.resolvePath.mockResolvedValueOnce("/repo/commands.py");
    f.manager.observe(task.sessionId, {
      type: "tool.started",
      callId: "link",
      title: "Write",
      preview: { kind: "write", path: `${task.scratchDir}/link/commands.py` },
    });
    await f.settled(() => expect(f.tasks()[0].status).toBe("blocked"));
    expect(f.manager.run("lead")!.status).toBe("active");
  });

  it("waits for scope verification before publishing a completed result", async () => {
    const f = setup();
    await f.start();
    await f.delegate(["brief.py"]);
    await f.settled(() => expect(f.host.submit).toHaveBeenCalledOnce());
    const task = f.tasks()[0];
    let resolve!: (path: string) => void;
    f.store.resolvePath.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    f.manager.observe(task.sessionId, {
      type: "tool.updated",
      callId: "late",
      title: "Write",
      status: "completed",
      preview: { kind: "write", path: "/outside.py" },
    });
    f.completions.get(task.sessionId)!({ status: "completed", text: "Done" });
    expect(f.tasks()[0].status).toBe("running");
    resolve("/outside.py");
    await f.settled(() => expect(f.tasks()[0].status).toBe("blocked"));
    await expect(f.call("review", { taskId: task.id })).rejects.toThrow(
      "blocked",
    );
  });

  it("accepts Windows drive paths inside an extended canonical scope", async () => {
    const f = setup();
    f.lead.cwd = "D:/Projects/repo-a";
    f.store.scopes.mockResolvedValueOnce(["//?/d:/projects/repo-a"]);
    await f.start();
    f.store.scopes.mockResolvedValueOnce(["//?/d:/projects/repo-a/src/a"]);
    await f.delegate(["src/a"]);
    await f.settled(() => expect(f.tasks()[0].status).toBe("running"));
    const task = f.tasks()[0];

    for (const path of [
      "src/a/relative.ts",
      "D:/Projects/repo-a/src/a/forward.ts",
      "D:\\Projects\\repo-a\\src\\a\\backward.ts",
    ]) {
      f.manager.observe(task.sessionId, {
        type: "tool.started",
        callId: path,
        title: "Edit",
        preview: { kind: "write", path },
      });
    }

    expect(f.manager.run("lead")!.status).toBe("active");
    expect(f.tasks()[0].status).toBe("running");
  });
});
