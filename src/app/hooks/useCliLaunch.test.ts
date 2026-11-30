// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Block, Session } from "../../features/sessions/model/session";
import type { SessionLaunch } from "../../features/sessions/model/sessionLaunch";
import type { CliRequest } from "../../features/agent-app/model/cliProtocol";
import {
  clearHabitRun,
  habitRunLaunches,
  markHabitRun,
} from "../../features/monos/model/monoHabits";
import { useCliLaunch, type CliLaunchPorts } from "./useCliLaunch";

const mocks = vi.hoisted(() => ({
  listen: vi.fn(),
  handle: vi.fn(),
  controlHandle: vi.fn(),
  controlRun: vi.fn(),
  getSession: vi.fn(),
  listSessions: vi.fn(),
  upsertSession: vi.fn(),
  isMonoSession: vi.fn(),
  monoForSession: vi.fn(),
  findMono: vi.fn(),
  resolveModel: vi.fn(() => ({ id: "resolved-model" })),
}));

vi.mock("../../platform/tauri/events", () => ({ listen: mocks.listen }));

vi.mock("../../features/agent-app/model/agentApp", async (original) => ({
  ...(await original<object>()),
  handleAgentApp: mocks.handle,
}));

vi.mock("../../features/sessions/data/sessionStore", () => ({
  getSession: mocks.getSession,
  listSessionsByProject: mocks.listSessions,
  upsertSession: mocks.upsertSession,
}));

vi.mock("../../features/sessions/model/models", async (original) => ({
  ...(await original<object>()),
  resolveModel: mocks.resolveModel,
}));

vi.mock("../../features/orchestration/model/orchestration", async (original) => ({
  ...(await original<object>()),
  orchestrator: {
    handle: mocks.controlHandle,
    run: mocks.controlRun,
  },
}));

vi.mock("../../features/monos/model/mono", async (original) => ({
  ...(await original<object>()),
  isMonoSession: mocks.isMonoSession,
  monoForSession: mocks.monoForSession,
  findMono: mocks.findMono,
}));

type Reply = {
  id: string;
  response: { ok: true; result: unknown } | { ok: false; error: string };
};

type Harness = {
  ports: CliLaunchPorts;
  sessions: Session[];
  replies: Reply[];
  set: ReturnType<typeof vi.fn>;
  ensureOpen: ReturnType<typeof vi.fn>;
  submit: ReturnType<typeof vi.fn>;
  saveDraft: ReturnType<typeof vi.fn>;
  launchStart: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
  remove: ReturnType<typeof vi.fn>;
  flushEvents: ReturnType<typeof vi.fn>;
  respond: ReturnType<typeof vi.fn>;
};

function block(overrides: Partial<Block> = {}): Block {
  return { id: "turn-1", role: "user", text: "do the thing", ...overrides };
}

function session(overrides: Partial<Session> = {}): Session {
  return {
    id: "source",
    harness: "opencode",
    model: "mock-model",
    modelSettings: {},
    runtimeMode: "supervised",
    title: "Source",
    cwd: "/project",
    blocks: [],
    ...overrides,
  };
}

function makePorts(
  sessions: Session[] = [session()],
  turnGen = new Map<string, number>(),
): Harness {
  const replies: Reply[] = [];
  const set = vi.fn();
  const ensureOpen = vi.fn(async (id: string) =>
    sessions.find((entry) => entry.id === id) ?? null,
  );
  const submit = vi.fn(() => true);
  const saveDraft = vi.fn(() => true);
  const launchStart = vi.fn(async () => undefined);
  const stop = vi.fn(async () => undefined);
  const remove = vi.fn(async () => true);
  const flushEvents = vi.fn();
  const respond = vi.fn(async (id: string, response: Reply["response"]) => {
    replies.push({ id, response });
  });
  const ports: CliLaunchPorts = {
    sessions: {
      ref: { current: sessions },
      set,
      ensureOpen,
      submit,
      saveDraft,
      turnGen: { current: turnGen },
    },
    launch: { start: launchStart },
    lifecycle: {
      stop,
      remove,
      removing: { current: new Set() },
      switchingWorktrees: { current: new Map() },
      flushEvents,
    },
    mono: { completionBatches: { current: null } },
    worktrees: {
      list: vi.fn(async () => ({ worktrees: [], defaultRoot: "/project" })),
      create: vi.fn(async () => ({
        path: "/project-worktree",
        branch: "main",
        head: "abc",
        isMain: false,
        locked: false,
        prunable: false,
        missing: false,
        dirty: false,
        unpushed: 0,
        sessionIds: [],
      })),
    },
    reply: { respond, onError: vi.fn() },
  };
  return {
    ports,
    sessions,
    replies,
    set,
    ensureOpen,
    submit,
    saveDraft,
    launchStart,
    stop,
    remove,
    flushEvents,
    respond,
  };
}

let root: Root;
let container: HTMLDivElement;
let handler: ((event: { payload: CliRequest }) => void) | null = null;
let eventId = 0;

function render(ports: CliLaunchPorts) {
  function Probe() {
    useCliLaunch(ports);
    return null;
  }
  act(() => root.render(createElement(Probe)));
}

async function dispatch(
  payload: Partial<CliRequest> & Pick<CliRequest, "action" | "requestId">,
) {
  if (!handler) throw new Error("listener was not registered");
  await act(async () => {
    handler!({
      payload: {
        id: `event-${++eventId}`,
        namespace: "app",
        sessionId: "source",
        input: {},
        ...payload,
      },
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function lastReply(harness: Harness): Reply | undefined {
  return harness.replies.at(-1);
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  eventId = 0;
  handler = null;
  mocks.listen.mockReset().mockImplementation((_event, listener) => {
    handler = listener;
    return Promise.resolve(() => undefined);
  });
  mocks.handle.mockReset().mockResolvedValue({ action: "ok" });
  mocks.controlHandle.mockReset().mockResolvedValue({ step: 1 });
  mocks.controlRun.mockReset().mockReturnValue(undefined);
  mocks.getSession.mockReset().mockResolvedValue(null);
  mocks.listSessions.mockReset().mockResolvedValue([]);
  mocks.upsertSession.mockReset().mockResolvedValue(true);
  mocks.isMonoSession.mockReset().mockReturnValue(false);
  mocks.monoForSession.mockReset().mockReturnValue(undefined);
  mocks.findMono.mockReset().mockReturnValue(undefined);
  mocks.resolveModel.mockClear();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  clearHabitRun("source");
  vi.unstubAllGlobals();
});

describe("useCliLaunch", () => {
  it("listens once and unsubscribes on unmount", async () => {
    const harness = makePorts();
    render(harness.ports);

    expect(mocks.listen).toHaveBeenCalledTimes(1);
    expect(mocks.listen.mock.calls[0][0]).toBe("kernelcode-control-request");

    await act(async () => root.unmount());
  });

  it("forwards control requests to the orchestrator and replies with the result", async () => {
    const harness = makePorts();
    render(harness.ports);

    await dispatch({
      namespace: "control",
      sessionId: "lead",
      requestId: "r1",
      action: "plan.read",
      input: { id: "x" },
    });

    expect(mocks.controlHandle).toHaveBeenCalledWith(
      "lead",
      "r1",
      "plan.read",
      { id: "x" },
    );
    expect(mocks.handle).not.toHaveBeenCalled();
    expect(lastReply(harness)).toEqual({
      id: expect.any(String),
      response: { ok: true, result: { step: 1 } },
    });
  });

  it("rejects an unknown namespace before touching the session", async () => {
    const harness = makePorts();
    render(harness.ports);

    await dispatch({
      namespace: "other",
      requestId: "r1",
      action: "sessions.list",
    });

    expect(mocks.handle).not.toHaveBeenCalled();
    expect(lastReply(harness)?.response).toEqual({
      ok: false,
      error: "Unknown CLI namespace",
    });
  });

  it("rejects a session that is absent or already managed", async () => {
    const harness = makePorts([]);
    render(harness.ports);

    await dispatch({ requestId: "r1", action: "sessions.list" });

    expect(mocks.handle).not.toHaveBeenCalled();
    expect(lastReply(harness)?.response).toEqual({
      ok: false,
      error: "This session cannot use the KernelCode app CLI",
    });
  });

  it("memoizes a request ID with the same action and input", async () => {
    const harness = makePorts();
    render(harness.ports);

    await dispatch({ requestId: "r1", action: "sessions.list", input: {} });
    await dispatch({ requestId: "r1", action: "sessions.list", input: {} });

    expect(mocks.handle).toHaveBeenCalledTimes(1);
    expect(harness.replies.map((reply) => reply.response.ok)).toEqual([
      true,
      true,
    ]);
  });

  it("rejects a reused request ID whose input changed", async () => {
    const harness = makePorts();
    render(harness.ports);

    await dispatch({ requestId: "r1", action: "sessions.list", input: {} });
    await dispatch({
      requestId: "r1",
      action: "sessions.list",
      input: { project: "/other" },
    });

    expect(mocks.handle).toHaveBeenCalledTimes(1);
    expect(lastReply(harness)?.response).toEqual({
      ok: false,
      error: "Request ID was already used with different input",
    });
  });

  it("forgets a failed receipt so the same request can be retried", async () => {
    const harness = makePorts();
    mocks.handle
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValueOnce({ action: "ok" });
    render(harness.ports);

    await dispatch({ requestId: "r1", action: "sessions.list" });
    await dispatch({ requestId: "r1", action: "sessions.list" });

    expect(mocks.handle).toHaveBeenCalledTimes(2);
    expect(lastReply(harness)?.response.ok).toBe(true);
  });

  it("keeps at most 256 receipts", async () => {
    const harness = makePorts();
    render(harness.ports);

    await act(async () => {
      for (let index = 0; index < 257; index += 1)
        handler!({
          payload: {
            id: `event-${++eventId}`,
            namespace: "app",
            sessionId: "source",
            requestId: `r${index}`,
            action: "sessions.list",
            input: {},
          },
        });
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(mocks.handle).toHaveBeenCalledTimes(257);
    await dispatch({ requestId: "r0", action: "sessions.list" });
    expect(mocks.handle).toHaveBeenCalledTimes(258);
  });

  it("starts a launch with the tab policy of the source session", async () => {
    const harness = makePorts();
    const launch = {
      prompt: "hello",
      cwd: "/project",
      harness: "opencode",
      model: "mock-model",
      reveal: true,
    } as SessionLaunch;
    mocks.handle.mockImplementation(
      async (_source, requestId, _action, _input, host) => {
        await host.start(
          launch,
          `app-source-${requestId}`,
          undefined,
          undefined,
        );
        return { started: true };
      },
    );
    render(harness.ports);

    await dispatch({
      requestId: "r1",
      action: "sessions.start",
      input: { prompt: "hello", reveal: true },
    });

    expect(harness.launchStart).toHaveBeenCalledWith(
      launch,
      "app-source-r1",
      undefined,
      undefined,
      true,
    );
    expect(lastReply(harness)?.response).toEqual({
      ok: true,
      result: { started: true },
    });
  });

  it("records a Mono launch on the calling turn and keeps it out of the workspace", async () => {
    const source = session({ blocks: [block({ id: "turn-1" })] });
    const harness = makePorts([source]);
    mocks.isMonoSession.mockImplementation((id) => id === "source");
    mocks.monoForSession.mockReturnValue({
      id: "mono-1",
      projects: ["/project"],
      showStartedSessionsInSidebar: false,
    });
    const launch = {
      prompt: "hello",
      cwd: "/project",
      harness: "opencode",
      model: "mock-model",
      reveal: true,
    } as SessionLaunch;
    mocks.handle.mockImplementation(
      async (_source, requestId, _action, _input, host) => {
        await host.start(launch, `app-source-${requestId}`);
      },
    );
    render(harness.ports);

    await dispatch({ requestId: "r1", action: "sessions.start" });

    expect(harness.launchStart).toHaveBeenCalledWith(
      launch,
      "app-source-r1",
      undefined,
      undefined,
      false,
    );
    expect(
      harness.ports.sessions.ref.current[0].blocks[0].monoSpawnedSessions,
    ).toEqual([
      {
        sessionId: "app-source-r1",
        cwd: "/project",
        title: "hello",
        harness: "opencode",
        model: "resolved-model",
      },
    ]);
    expect(harness.set).toHaveBeenCalled();
  });

  it("puts a habit run's launches on its report instead of the Mono", async () => {
    const harness = makePorts();
    markHabitRun("source", "mono-1");
    const launch = {
      prompt: "hello",
      cwd: "/project",
      harness: "opencode",
      model: "mock-model",
      reveal: true,
    } as SessionLaunch;
    mocks.handle.mockImplementation(
      async (_source, requestId, _action, _input, host) => {
        await host.start(launch, `app-source-${requestId}`);
      },
    );
    render(harness.ports);

    await dispatch({ requestId: "r1", action: "sessions.start" });

    expect(habitRunLaunches("source")).toEqual([
      {
        sessionId: "app-source-r1",
        cwd: "/project",
        title: "hello",
        harness: "opencode",
        model: "resolved-model",
      },
    ]);
    expect(harness.set).not.toHaveBeenCalled();
  });

  it("submits a follow-up once and reports the settlement", async () => {
    const target = session({ id: "target", title: "Target" });
    const harness = makePorts([session(), target]);
    mocks.handle.mockImplementation(
      async (_source, requestId, _action, _input, host) =>
        host.send("target", "continue", `app-source-${requestId}`),
    );
    render(harness.ports);

    await dispatch({ requestId: "r1", action: "sessions.send" });

    expect(harness.submit).toHaveBeenCalledWith("target", "continue", [], {
      appRequestId: "app-source-r1",
    });
    expect(lastReply(harness)?.response).toEqual({
      ok: true,
      result: { alreadySubmitted: false },
    });
  });

  it("saves a draft through the flush boundary", async () => {
    const target = session({ id: "target", title: "Target" });
    const harness = makePorts([session(), target]);
    mocks.handle.mockImplementation(
      async (_source, requestId, _action, _input, host) =>
        host.draft("target", "later", `app-source-${requestId}`),
    );
    render(harness.ports);

    await dispatch({ requestId: "r1", action: "sessions.draft" });

    expect(harness.saveDraft).toHaveBeenCalledWith(
      "target",
      "later",
      [],
      "app-source-r1",
    );
    expect(lastReply(harness)?.response).toEqual({
      ok: true,
      result: { alreadySaved: false, draft: true },
    });
  });

  it("stops a regular session and flushes harness events", async () => {
    const target = session({ id: "target", title: "Target" });
    const harness = makePorts([session(), target]);
    mocks.handle.mockImplementation(
      async (_source, _requestId, _action, _input, host) =>
        host.stop("target"),
    );
    render(harness.ports);

    await dispatch({ requestId: "r1", action: "sessions.stop" });

    expect(harness.stop).toHaveBeenCalledWith("target");
    expect(harness.flushEvents).toHaveBeenCalledTimes(1);
    expect(lastReply(harness)?.response.ok).toBe(true);
  });

  it("removes a regular session through the CLI origin", async () => {
    const target = session({ id: "target", title: "Target" });
    const harness = makePorts([session(), target]);
    mocks.handle.mockImplementation(
      async (_source, _requestId, _action, _input, host) =>
        host.remove("target", "archive"),
    );
    render(harness.ports);

    await dispatch({ requestId: "r1", action: "sessions.archive" });

    expect(harness.remove).toHaveBeenCalledWith(
      "target",
      "archive",
      true,
      "cli",
    );
    expect(lastReply(harness)?.response.ok).toBe(true);
  });

  it("posts an artifact card on the session's user turn and persists it", async () => {
    const source = session({ blocks: [block({ id: "turn-1" })] });
    const harness = makePorts([source]);
    mocks.handle.mockImplementation(
      async (_source, _requestId, _action, _input, host) => {
        await host.postArtifact?.("source", {
          id: "artifact-1",
          kind: "document",
          title: "Spec",
        });
        return { attached: true };
      },
    );
    render(harness.ports);

    await dispatch({ requestId: "r1", action: "artifacts.write" });

    expect(
      harness.ports.sessions.ref.current[0].blocks[0].artifactCards,
    ).toEqual([{ id: "artifact-1", kind: "document", title: "Spec" }]);
    expect(mocks.upsertSession).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "source",
        blocks: [
          expect.objectContaining({
            id: "turn-1",
            artifactCards: [
              { id: "artifact-1", kind: "document", title: "Spec" },
            ],
          }),
        ],
      }),
    );
    expect(lastReply(harness)?.response.ok).toBe(true);
  });

  it("reports a rejected action as the exact error message", async () => {
    const harness = makePorts();
    mocks.handle.mockRejectedValue(new Error("specific failure"));
    render(harness.ports);

    await dispatch({ requestId: "r1", action: "sessions.list" });

    expect(lastReply(harness)?.response).toEqual({
      ok: false,
      error: "specific failure",
    });
  });
});
