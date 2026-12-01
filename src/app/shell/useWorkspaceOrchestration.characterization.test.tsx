// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Session } from "../../features/sessions/model/session";
import type { OrchestrationRun } from "../../features/orchestration/model/orchestrationState";
import type { WorkspaceTab } from "../../features/workspace/model/layout";

const bridge = vi.hoisted(() => ({
  invoke: vi.fn(async () => undefined),
  invokeCommand: vi.fn(async () => undefined),
}));
const harness = vi.hoisted(() => ({
  appendSteerUser: vi.fn((session: Record<string, unknown>) => ({
    ...session,
    steered: true,
  })),
  bindHarnessSession: vi.fn(),
  canSteerHarness: vi.fn(() => true),
  forgetHarnessSession: vi.fn(async () => undefined),
  isLiveHarness: vi.fn(() => true),
  respondHarnessApproval: vi.fn(),
  respondHarnessQuestion: vi.fn(),
  steerHarnessTurn: vi.fn(async () => undefined),
  stopHarnessSession: vi.fn(async () => undefined),
}));
const modelBridge = vi.hoisted(() => ({
  applySessionCheckpoint: vi.fn(async () => ({ files: [], alreadyApplied: 0 })),
  forgetSessionCheckpoint: vi.fn(async () => undefined),
  flushSessionCheckpoint: vi.fn(async () => undefined),
  notifyReviewChanged: vi.fn(),
  sessionCheckpointCleanupSafe: vi.fn(async () => true),
}));
const approvals = vi.hoisted(() => ({
  onApproval: vi.fn(),
  onQuestionReply: vi.fn(),
  onQuestionInteraction: vi.fn(),
  onOpenApprovalSession: vi.fn(),
}));
const cli = vi.hoisted(() => ({ useCliLaunch: vi.fn() }));

vi.mock("../../platform/tauri/invoke", () => ({ invoke: bridge.invoke }));
vi.mock("../../platform/tauri/commands", () => ({
  invokeCommand: bridge.invokeCommand,
}));
vi.mock("../../integrations/harness", () => harness);
vi.mock("./workspaceModelBridge", () => modelBridge);
vi.mock("../hooks/useApprovalHandlers", () => ({
  useApprovalHandlers: () => approvals,
}));
vi.mock("../hooks/useCliLaunch", () => cli);

import { orchestrator } from "../../features/orchestration/model/orchestration";
import { useWorkspaceOrchestration } from "./useWorkspaceOrchestration";
import type { WorkspaceBtwCommandsState } from "./useWorkspaceBtwCommands";

type Api = ReturnType<typeof useWorkspaceOrchestration>;

let root: Root;
let container: HTMLDivElement;

function session(id: string, patch: Partial<Session> = {}): Session {
  return {
    id,
    harness: "opencode",
    cwd: "/project",
    model: "model",
    blocks: [],
    ...patch,
  } as Session;
}

function state(overrides: Partial<WorkspaceBtwCommandsState> = {}) {
  const sessions = [session("lead"), session("worker")];
  return {
    activeTabId: "tab",
    checkOpenWorktreeFiles: vi.fn(),
    decideMonoBlockRef: { current: vi.fn() },
    ensureOpenSession: vi.fn(),
    flushHarnessEvents: vi.fn(),
    focusOpenSession: vi.fn(() => true),
    launchSession: vi.fn(),
    monoCompletionBatches: [],
    onRemoveHistorySession: vi.fn(),
    onSaveDraft: vi.fn(),
    onSelectHistorySession: vi.fn(async () => undefined),
    onStop: vi.fn(),
    orchestrationRuns: [] as OrchestrationRun[],
    removingSessionIds: new Set<string>(),
    sessions,
    sessionsRef: { current: sessions },
    setActiveTabId: vi.fn(),
    setHistory: vi.fn(),
    setInspectedWorkerId: vi.fn(),
    setSessions: vi.fn(),
    setStoredLinkedSessions: vi.fn(),
    setTabs: vi.fn(),
    submitSession: vi.fn(() => true),
    switchingWorktrees: false,
    t: (key: string) => key,
    tabs: [] as WorkspaceTab[],
    turnGen: { current: new Map<string, number>() },
    ...overrides,
  } as unknown as WorkspaceBtwCommandsState;
}

function mount(value: WorkspaceBtwCommandsState) {
  let api!: Api;
  function Probe({ state: current }: { state: WorkspaceBtwCommandsState }) {
    api = useWorkspaceOrchestration(current);
    return null;
  }
  act(() => root.render(createElement(Probe, { state: value })));
  return {
    get: () => api,
    rerender: (next: WorkspaceBtwCommandsState) =>
      act(() => root.render(createElement(Probe, { state: next }))),
  };
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("useWorkspaceOrchestration", () => {
  it("spreads the workspace state and adds the approval handlers", () => {
    const value = state();
    const api = mount(value).get();
    expect(api.sessions).toBe(value.sessions);
    expect(api.onApproval).toBe(approvals.onApproval);
    expect(api.onQuestionReply).toBe(approvals.onQuestionReply);
    expect(api.onQuestionInteraction).toBe(approvals.onQuestionInteraction);
    expect(api.onOpenApprovalSession).toBe(approvals.onOpenApprovalSession);
  });

  it("attaches worker leads and consolidates worker tabs", () => {
    const run = {
      leadId: "lead",
      tasks: [{ sessionId: "worker" }],
    } as unknown as OrchestrationRun;
    const tabs = [
      {
        kind: "session",
        id: "tab",
        focusedId: "lead",
        editorPanes: [],
        terminalPanes: [],
        layout: {
          type: "split",
          id: "split",
          dir: "row",
          children: [
            { type: "leaf", id: "lead" },
            { type: "leaf", id: "worker" },
          ],
          sizes: [0.5, 0.5],
        },
      },
    ] as unknown as WorkspaceTab[];
    const value = state({ orchestrationRuns: [run], tabs });
    mount(value);

    const attach = vi.mocked(value.setSessions).mock.calls[0]?.[0];
    expect(typeof attach).toBe("function");
    if (typeof attach === "function") {
      const next = attach([
        session("lead"),
        session("worker", { orchestrationLeadId: undefined }),
      ]);
      expect(next?.[1]?.orchestrationLeadId).toBe("lead");
    }

    const consolidate = vi.mocked(value.setTabs).mock.calls[0]?.[0] as WorkspaceTab[];
    expect(consolidate[0]?.layout).toEqual({ type: "leaf", id: "lead" });
  });

  it("binds the engine host with the current session state", async () => {
    const bind = vi.spyOn(orchestrator, "bind");
    const value = state();
    mount(value);
    expect(bind).toHaveBeenCalledTimes(1);
    const host = bind.mock.calls[0]![0];
    expect(host.session("lead")?.id).toBe("lead");
    expect(host.sessions()).toHaveLength(2);

    host.respondApproval("lead", 7, "allow");
    expect(harness.respondHarnessApproval).toHaveBeenCalledWith(
      "opencode",
      "lead",
      7,
      "allow",
    );
    host.answerQuestion("worker", 8, { kind: "skipped" });
    expect(harness.respondHarnessQuestion).toHaveBeenCalledWith(
      "opencode",
      "worker",
      8,
      { kind: "skipped" },
    );

    host.submit("lead", "hello", vi.fn());
    await Promise.resolve();
    expect(value.submitSession).toHaveBeenCalledWith(
      "lead",
      "hello",
      [],
      { managed: true, onSettled: expect.any(Function) },
    );

    await host.stop("worker");
    expect(value.onStop).toHaveBeenCalledWith("worker", true);
    expect(bridge.invoke).toHaveBeenCalledWith("harness_kill", {
      sessionId: "worker",
    });
    expect(bridge.invoke).toHaveBeenCalledWith("control_turn_finished", {
      sessionId: "worker",
    });
  });

  it("steers a live worker after recording the message", async () => {
    const bind = vi.spyOn(orchestrator, "bind");
    const busy = session("worker", { busy: true });
    const value = state();
    value.sessionsRef.current = [busy];
    value.sessions = [busy];
    mount(value);
    const host = bind.mock.calls[0]![0];

    await host.steer("worker", "change course");

    expect(harness.appendSteerUser).toHaveBeenCalledWith(busy, "change course");
    expect(value.setSessions).toHaveBeenCalled();
    expect(harness.steerHarnessTurn).toHaveBeenCalledWith(
      expect.objectContaining({
        harness: "opencode",
        sessionId: "worker",
        text: "change course",
      }),
    );
  });

  it("keeps the CLI launch on the latest workspace state", () => {
    const first = state();
    const second = state();
    const harness = mount(first);
    harness.rerender(second);
    const last = vi.mocked(cli.useCliLaunch).mock.calls.at(-1)?.[0];
    expect(last.sessions.ref.current).toBe(second.sessionsRef.current);
    expect(last.lifecycle.stop).toBe(second.onStop);
  });
});
