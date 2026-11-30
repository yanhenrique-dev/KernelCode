// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SubmitOptions } from "../model/submission";
import {
  agentNotesPrompt,
  useSessionSubmit,
  type SessionSubmitDeps,
} from "./useSessionSubmission";
import {
  newSession,
  type Block,
  type Session,
} from "../../features/sessions/model/session";
import {
  registerHarness,
  resetHarnessRegistryForTests,
  type HarnessAdapter,
} from "../../integrations/harness/core/registry";
import { createEditedResendCoordinator } from "../../features/sessions/model/editLastTurn";
import { registerRemoteSessionActions } from "../../features/connections/model/remoteSessionActions";
import { rememberRemoteProject } from "../../features/connections/model/remoteProjects";
import { createMono, updateMono } from "../../features/monos/model/mono";
import { saveAgentNotesEnabled } from "../../features/settings/model/prefs";

vi.mock("../../shared/lib/locale", () => ({
  useLocale: () => ({
    t: (first: string, second?: string) =>
      typeof second === "string" ? second : first,
  }),
  // Some modules call `t(key)`, while `trNow` calls `t(locale, key)`.
  t: (first: string, second?: string) =>
    typeof second === "string" ? second : first,
  loadLocale: () => "en",
}));

function session(overrides: Partial<Session> = {}): Session {
  return {
    ...newSession("opencode", "/project"),
    id: "s1",
    ...overrides,
  };
}

function block(overrides: Partial<Block> = {}): Block {
  return {
    id: "b1",
    role: "user",
    text: "hello",
    ...overrides,
  };
}

function adapter(overrides: Partial<HarnessAdapter> = {}): HarnessAdapter {
  return {
    id: "opencode",
    live: true,
    canSteer: true,
    sendTurn: vi.fn(async () => undefined),
    steerTurn: vi.fn(async () => undefined),
    cancelTurn: vi.fn(async () => undefined),
    respondApproval: vi.fn(),
    stopSession: vi.fn(async () => undefined),
    forgetSession: vi.fn(async () => undefined),
    bindSession: vi.fn(),
    ...overrides,
  };
}

function makeDeps(initial: Session[] = [session()]) {
  const sessionsRef = { current: initial };
  const setSessions = vi.fn(
    (update: Session[] | ((current: Session[]) => Session[])) => {
      sessionsRef.current =
        typeof update === "function" ? update(sessionsRef.current) : update;
    },
  );
  const editedResends = createEditedResendCoordinator();
  const workspaceNavigation = {
    isSwitching: vi.fn(() => false),
  };
  const enqueueHarnessEvent = vi.fn();
  const flushHarnessEvents = vi.fn();
  const dismissNoticesForContinuedSession = vi.fn();
  const deps: SessionSubmitDeps = {
    state: { sessionsRef, setSessions },
    refs: {
      activeSessionIdRef: { current: "s1" },
      removingSessionIds: { current: new Set<string>() },
      removingWorktreePaths: { current: new Set<string>() },
      switchingWorktrees: { current: new Map<string, string>() },
      stopSettlingRef: { current: new Map() },
      turnGen: { current: new Map<string, number>() },
      projectLocationSyncs: { current: new Map() },
    },
    flows: {
      applyProjectLocationChange: vi.fn(async () => undefined),
      dismissNoticesForContinuedSession,
      enqueueHarnessEvent,
      flushHarnessEvents,
      submitAfterProjectSyncRef: { current: vi.fn(() => false) },
    },
    editing: { editedResends },
    workspace: {
      workspaceNavigation:
        workspaceNavigation as unknown as SessionSubmitDeps["workspace"]["workspaceNavigation"],
      workspacePins: { current: new Map() },
    },
    helpers: {
      trackSessionEdits: vi.fn(),
      nudgeWorkspace: vi.fn(),
      nudgeOpenEditors: vi.fn(),
    },
  };
  return {
    deps,
    sessionsRef,
    setSessions,
    editedResends,
    workspaceNavigation,
    enqueueHarnessEvent,
    flushHarnessEvents,
    dismissNoticesForContinuedSession,
  };
}

let root: Root;
let container: HTMLDivElement;
let submit: ReturnType<typeof useSessionSubmit>["submitSession"];
let unregisterRemote: (() => void) | undefined;

function mount(deps: SessionSubmitDeps) {
  function Probe() {
    submit = useSessionSubmit(deps).submitSession;
    return null;
  }
  act(() => root.render(createElement(Probe)));
  return (
    sessionId: string,
    text: string,
    attachments: Parameters<typeof submit>[2] = [],
    options?: SubmitOptions,
  ) => {
    let result: ReturnType<typeof submit> = false;
    act(() => {
      result = submit(sessionId, text, attachments, options);
    });
    return result;
  };
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.clear();
  resetHarnessRegistryForTests();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  unregisterRemote?.();
  unregisterRemote = undefined;
  container.remove();
  resetHarnessRegistryForTests();
  vi.unstubAllGlobals();
});

describe("useSessionSubmit gates", () => {
  it("delegates a remote session to its registered actions", () => {
    const remote = rememberRemoteProject("env-1", {
      id: "project-1",
      cwd: "/home/me/app",
      name: "app",
    });
    const remoteSubmit = vi.fn(() => true);
    unregisterRemote = registerRemoteSessionActions("s1", {
      buildPlan: vi.fn(),
      submit: remoteSubmit,
      saveDraft: vi.fn(),
      stop: vi.fn(),
      compact: vi.fn(() => false),
      approve: vi.fn(),
      answer: vi.fn(),
    });
    const mounted = makeDeps([session({ cwd: remote.key })]);
    const send = mount(mounted.deps);

    expect(send("s1", "hello")).toBe(true);
    expect(remoteSubmit).toHaveBeenCalledWith("hello", [], undefined);
  });

  it("reports false when the remote session refuses the turn", () => {
    const remote = rememberRemoteProject("env-2", {
      id: "project-2",
      cwd: "/home/me/other",
      name: "other",
    });
    unregisterRemote = registerRemoteSessionActions("s1", {
      buildPlan: vi.fn(),
      submit: vi.fn(() => false),
      saveDraft: vi.fn(),
      stop: vi.fn(),
      compact: vi.fn(() => false),
      approve: vi.fn(),
      answer: vi.fn(),
    });
    const mounted = makeDeps([session({ cwd: remote.key })]);
    const send = mount(mounted.deps);

    expect(send("s1", "hello")).toBe(false);
  });

  it("rejects a submit while an edited resend is active", () => {
    const mounted = makeDeps();
    mounted.editedResends.start("s1");
    const send = mount(mounted.deps);

    expect(send("s1", "hello")).toBe(false);
  });

  it("fails a managed submit when the target is unavailable or busy", () => {
    const missing = makeDeps([]);
    const missingSettled = vi.fn();
    expect(
      mount(missing.deps)("s1", "hello", [], {
        managed: true,
        onSettled: missingSettled,
      }),
    ).toBe(false);
    expect(missingSettled).toHaveBeenCalledWith({
      status: "failed",
      text: "",
      error: "app.gate.session.unavailable",
    });

    const busy = makeDeps([session({ busy: true })]);
    const busySettled = vi.fn();
    expect(
      mount(busy.deps)("s1", "hello", [], {
        managed: true,
        onSettled: busySettled,
      }),
    ).toBe(false);
    expect(busySettled).toHaveBeenCalledWith({
      status: "failed",
      text: "",
      error: "app.gate.session.unavailable",
    });
  });

  it("rejects a session being removed or switching worktrees", () => {
    const removing = makeDeps();
    removing.deps.refs.removingSessionIds.current.add("s1");
    expect(mount(removing.deps)("s1", "hello")).toBe(false);

    const switching = makeDeps();
    switching.deps.refs.switchingWorktrees.current.set("s1", "/next");
    expect(mount(switching.deps)("s1", "hello")).toBe(false);
  });

  it("rejects a session while workspace navigation is switching", () => {
    const mounted = makeDeps();
    mounted.workspaceNavigation.isSwitching.mockReturnValue(true);
    const send = mount(mounted.deps);

    expect(send("s1", "hello")).toBe(false);
  });

  it("rejects a busy session for CLI and CI repair submissions", () => {
    const busy = makeDeps([session({ busy: true })]);
    const send = mount(busy.deps);

    expect(send("s1", "hello", [], { appRequestId: "cli-1" })).toBe(false);
    expect(
      send("s1", "fix", [], { ciRepair: { prompt: "fix" } as never }),
    ).toBe(false);
  });

  it("rejects missing, removed or locked sessions", () => {
    expect(mount(makeDeps([]).deps)("s1", "hello")).toBe(false);
    expect(
      mount(makeDeps([session({ worktreeRemoved: true })]).deps)("s1", "hello"),
    ).toBe(false);

    const locked = makeDeps([session({ cwd: "/project/worktree" })]);
    locked.deps.refs.removingWorktreePaths.current.add("/project");
    expect(mount(locked.deps)("s1", "hello")).toBe(false);

    const worktree = makeDeps([
      session({ worktreeCwd: "/project/wt/s1" }),
    ]);
    worktree.deps.refs.removingWorktreePaths.current.add("/project/wt");
    expect(mount(worktree.deps)("s1", "hello")).toBe(false);
  });

  it("rejects a draft id that is not an unsent user turn", () => {
    const mounted = makeDeps();
    const send = mount(mounted.deps);

    expect(send("s1", "hello", [], { draftBlockId: "missing" })).toBe(false);
  });

  it("clears a saved draft before applying the empty-turn guard", () => {
    const mounted = makeDeps([
      session({
        blocks: [block({ id: "draft-1", text: "saved draft", draft: true })],
      }),
    ]);
    const send = mount(mounted.deps);

    expect(send("s1", "   ", [], { draftBlockId: "draft-1" })).toBe(false);
  });

  it("rejects an edited resend without a last editable turn", () => {
    const mounted = makeDeps();
    const send = mount(mounted.deps);

    expect(send("s1", "hello", [], { resendEdited: true })).toBe(false);
  });

  it("rejects build without a reviewable plan", () => {
    const mounted = makeDeps();
    const send = mount(mounted.deps);

    expect(send("s1", "hello", [], { intent: "build" })).toBe(false);
  });

  it("rejects an unknown queued message", () => {
    const mounted = makeDeps();
    const send = mount(mounted.deps);

    expect(send("s1", "hello", [], { queuedMessageId: "missing" })).toBe(false);
  });

  it("rejects an empty turn", () => {
    const mounted = makeDeps();
    const send = mount(mounted.deps);

    expect(send("s1", "   ")).toBe(false);
  });

  it("rejects a turn while a handoff is being prepared", () => {
    const mounted = makeDeps([
      session({
        blocks: [
          block({
            id: "handoff-1",
            role: "handoff",
            text: "",
            handoff: {
              from: "opencode",
              to: "opencode",
              status: "preparing",
            },
          }),
        ],
      }),
    ]);
    const send = mount(mounted.deps);

    expect(send("s1", "hello")).toBe(false);
  });

  it("rejects /operator in plan mode", () => {
    const mounted = makeDeps();
    const send = mount(mounted.deps);

    expect(send("s1", "/operator inspect the project", [], { intent: "plan" }))
      .toBe(false);
    expect(mounted.enqueueHarnessEvent).toHaveBeenCalledWith("s1", {
      type: "status",
      text: "app.operator_conditional",
    });
  });

  it("appends the offline notice when the harness is not live", () => {
    const mounted = makeDeps();
    const onSettled = vi.fn();
    const send = mount(mounted.deps);

    expect(
      send("s1", "hello", [], { onSettled, projectLocationReady: true }),
    ).toBe(true);
    expect(onSettled).toHaveBeenCalledWith({
      status: "failed",
      text: "",
      error: "app.gate.turn.harness_offline",
    });
    const updated = mounted.sessionsRef.current[0];
    expect(
      updated.blocks.some(
        (entry) => entry.role === "user" && entry.text === "hello",
      ),
    ).toBe(true);
    expect(
      updated.blocks.some(
        (entry) => entry.role === "system" && entry.notice === "error",
      ),
    ).toBe(true);
  });

  it("queues a busy Mono message before its provider is connected", () => {
    const mono = createMono([]);
    updateMono(mono.id, (current) => ({ ...current, sessionId: "s1" }));
    const mounted = makeDeps([session({ busy: true })]);
    const send = mount(mounted.deps);

    expect(send("s1", "remember this")).toBe(true);
    expect(mounted.sessionsRef.current[0].queuedMessages).toEqual([
      expect.objectContaining({ text: "remember this" }),
    ]);
  });

  it("steers a busy live session when it can accept follow-ups", async () => {
    const steerTurn = vi.fn(async () => undefined);
    registerHarness(adapter({ steerTurn }));
    const mounted = makeDeps([session({ busy: true })]);
    const send = mount(mounted.deps);

    expect(send("s1", "steer now", [], { followUpBehavior: "steer" })).toBe(
      true,
    );
    await vi.waitFor(() => expect(steerTurn).toHaveBeenCalledTimes(1));
    expect(mounted.sessionsRef.current[0].blocks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ role: "user", text: "steer now" }),
      ]),
    );
  });


    it("admits a busy follow-up into a harness that owns its prompt queue", async () => {
    const queueTurn = vi.fn(async (_input: unknown) => "m1");
    registerHarness(
      adapter({
        id: "opencode",
        canSteer: false,
        canQueueTurn: () => true,
        queueTurn,
      }),
    );
    const mounted = makeDeps([
      session({
        harness: "opencode",
        model: "opencode:deepseek-official/deepseek-v4-flash",
        busy: true,
      }),
    ]);
    const send = mount(mounted.deps);

    expect(send("s1", "queue natively")).toBe(true);
    const queued = mounted.sessionsRef.current[0].queuedMessages?.[0];
    expect(queued).toMatchObject({
      text: "queue natively",
      admitted: true,
      admittedBlock: expect.objectContaining({
        role: "user",
        text: "queue natively",
      }),
    });
    // The block belongs to the turn the provider starts, not to this one.
    expect(
      mounted.sessionsRef.current[0].blocks.some(
        (block) => block.role === "user" && block.text === "queue natively",
      ),
    ).toBe(false);

    await vi.waitFor(() => expect(queueTurn).toHaveBeenCalledTimes(1));
    expect(queueTurn.mock.calls[0][0]).toMatchObject({
      sessionId: "s1",
      text: "queue natively",
    });
    await vi.waitFor(() =>
      expect(
        mounted.sessionsRef.current[0].queuedMessages?.[0]?.admittedId,
      ).toBe("m1"),
    );
    expect(mounted.dismissNoticesForContinuedSession).toHaveBeenCalledWith(
      "s1",
    );
  });

  it("queues a follow-up for a busy live session", () => {
    registerHarness(adapter());
    const mounted = makeDeps([session({ busy: true })]);
    const send = mount(mounted.deps);

    expect(
      send("s1", "follow up", [], { followUpBehavior: "queue" }),
    ).toBe(true);
    expect(mounted.sessionsRef.current[0].queuedMessages).toEqual([
      expect.objectContaining({ text: "follow up" }),
    ]);
    expect(mounted.dismissNoticesForContinuedSession).toHaveBeenCalledWith(
      "s1",
    );
  });

  it("reports a busy session whose harness cannot steer", () => {
    registerHarness(adapter({ canSteer: false }));
    const mounted = makeDeps([session({ busy: true })]);
    const send = mount(mounted.deps);

    expect(
      send("s1", "follow up", [], { followUpBehavior: "steer" }),
    ).toBe(false);
    expect(mounted.enqueueHarnessEvent).toHaveBeenCalledWith("s1", {
      type: "status",
      text: "app.session.followup_midturn",
    });
    expect(mounted.flushHarnessEvents).toHaveBeenCalled();
  });

  it("adds no notes context when agent Notes access is off", () => {
    saveAgentNotesEnabled(false);
    expect(agentNotesPrompt()).toBeNull();
  });

  it("adds one short read-only notes line when access is on", () => {
    saveAgentNotesEnabled(true);
    const prompt = agentNotesPrompt();
    expect(prompt).toContain("<kernelcode_notes>");
    expect(prompt).toContain("notes read");
    expect(prompt).toContain("no note bodies are included here");
  });
});
