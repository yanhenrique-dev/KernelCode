// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SendTurnInput } from "../../integrations/harness/core/types";
import {
  registerHarness,
  resetHarnessRegistryForTests,
} from "../../integrations/harness/core/registry";
import { saveLocale } from "../../shared/lib/locale";
import {
  adapter,
  block,
  connectHarnessEventQueue,
  deferred,
  makeDeps,
  mountSubmit,
  session,
  SESSION_ID,
} from "../../test/fixtures/sessionSubmission";

const { invokeMock, synchronizeProjectLocation } = vi.hoisted(() => ({
  invokeMock: vi.fn(),
  synchronizeProjectLocation: vi.fn(),
}));

vi.mock("../../platform/tauri/invoke", () => ({
  invoke: invokeMock,
  isTauri: () => false,
  convertFileSrc: (path: string) => path,
}));

vi.mock("../../features/projects/data/projectLocation", () => ({
  synchronizeProjectLocation,
}));

let root: Root;
let container: HTMLDivElement;

async function waitFor(assertion: () => void): Promise<void> {
  await act(async () => {
    await vi.waitFor(assertion, { timeout: 2_000 });
  });
}

function invokeArgs(command: string): Record<string, unknown> | undefined {
  const call = invokeMock.mock.calls.find((entry) => entry[0] === command);
  return call?.[1] as Record<string, unknown> | undefined;
}

async function settledOnce(onSettled: ReturnType<typeof vi.fn>) {
  await waitFor(() => expect(onSettled).toHaveBeenCalledTimes(1));
  return onSettled.mock.calls[0]?.[0] as Record<string, unknown>;
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.clear();
  saveLocale("en");
  resetHarnessRegistryForTests();
  invokeMock.mockReset();
  invokeMock.mockResolvedValue(undefined);
  synchronizeProjectLocation.mockReset();
  synchronizeProjectLocation.mockResolvedValue({
    path: "/project",
    identity: "identity-1",
    moved: false,
  });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  resetHarnessRegistryForTests();
  vi.unstubAllGlobals();
});

describe("useSessionSubmit result characterization", () => {
  it("settles a completed turn once, titles the first turn and checkpoints it", async () => {
    const generateTitle = vi.fn(async () => ({
      title: "Fix the build",
      workItem: null,
    }));
    const sendTurn = vi.fn(async (input: SendTurnInput) => {
      input.onEvent({ type: "message.delta", text: "done" });
      input.onEvent({ type: "message.completed" });
    });
    registerHarness(adapter({ generateTitle, sendTurn }));
    const mounted = makeDeps([session({ blocks: [] })]);
    const onSettled = vi.fn();
    const submit = mountSubmit(root, mounted.deps);

    await expect(
      submit.send(SESSION_ID, "hello", [], {
        projectLocationReady: true,
        onSettled,
      }),
    ).resolves.toBe(true);

    const outcome = await settledOnce(onSettled);
    expect(outcome).toMatchObject({ status: "completed", text: "done" });
    expect(generateTitle).toHaveBeenCalledWith(
      expect.objectContaining({
        sessionId: SESSION_ID,
        cwd: "/project",
        message: "hello",
      }),
    );
    await waitFor(() =>
      expect(mounted.sessionsRef.current[0]?.title).toBe(
        "opencode · Fix the build",
      ),
    );

    const begin = invokeArgs("session_checkpoint_begin_turn");
    const finish = invokeArgs("session_checkpoint_finish_turn");
    expect(begin).toMatchObject({
      sessionId: SESSION_ID,
      cwd: "/project",
    });
    expect(finish).toMatchObject({
      sessionId: SESSION_ID,
      cwd: "/project",
      turnId: begin?.turnId,
    });
  });

  it("refreshes the title of a later turn when asked", async () => {
    const generateTitle = vi.fn(async () => ({
      title: "Refreshed title",
      workItem: null,
    }));
    registerHarness(adapter({ generateTitle }));
    const mounted = makeDeps([
      session({
        title: "Old title",
        blocks: [
          block({ id: "u1", text: "earlier" }),
          block({ id: "a1", role: "assistant", text: "answer" }),
        ],
      }),
    ]);
    const onSettled = vi.fn();
    const submit = mountSubmit(root, mounted.deps);

    await submit.send(SESSION_ID, "refresh this", [], {
      projectLocationReady: true,
      refreshTitle: true,
      onSettled,
    });
    await settledOnce(onSettled);

    expect(generateTitle).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(mounted.sessionsRef.current[0]?.title).toBe(
        "opencode · Refreshed title",
      ),
    );
  });

  it("settles a rejected send as failed, stops the provider and clears busy", async () => {
    const sendTurn = vi.fn(async () => {
      throw new Error("adapter exploded");
    });
    const stopSession = vi.fn(async () => undefined);
    registerHarness(adapter({ sendTurn, stopSession }));
    const mounted = makeDeps();
    const onSettled = vi.fn();
    const submit = mountSubmit(root, mounted.deps);

    await submit.send(SESSION_ID, "hello", [], {
      projectLocationReady: true,
      onSettled,
    });

    const outcome = await settledOnce(onSettled);
    expect(outcome).toMatchObject({
      status: "failed",
      error: "adapter exploded",
    });
    expect(stopSession).toHaveBeenCalledWith(SESSION_ID);
    expect(mounted.enqueueHarnessEvent).toHaveBeenCalledWith(SESSION_ID, {
      type: "session.error",
      message: "adapter exploded",
    });
    expect(mounted.sessionsRef.current[0]?.busy).toBe(false);
    expect(invokeArgs("session_checkpoint_finish_turn")).toBeDefined();
  });

  it("settles as cancelled when another turn supersedes the result", async () => {
    const turn = deferred<void>();
    const sendTurn = vi.fn(async () => {
      await turn.promise;
    });
    registerHarness(adapter({ sendTurn }));
    const mounted = makeDeps();
    const onSettled = vi.fn();
    const submit = mountSubmit(root, mounted.deps);

    await submit.send(SESSION_ID, "hello", [], {
      projectLocationReady: true,
      onSettled,
    });
    await waitFor(() => expect(sendTurn).toHaveBeenCalledTimes(1));
    mounted.deps.refs.turnGen.current.set(SESSION_ID, 99);
    turn.resolve(undefined);

    const outcome = await settledOnce(onSettled);
    expect(outcome).toMatchObject({ status: "cancelled" });
    const begin = invokeArgs("session_checkpoint_begin_turn");
    expect(invokeArgs("session_checkpoint_finish_turn")).toMatchObject({
      turnId: begin?.turnId,
    });
  });

  it("promotes a completed plan-mode reply into a plan block", async () => {
    const sendTurn = vi.fn(async (input: SendTurnInput) => {
      input.onEvent({
        type: "message.delta",
        text: "# Plan\n\n- Extract the queue\n- Add tests",
      });
      input.onEvent({ type: "message.completed" });
    });
    registerHarness(adapter({ sendTurn }));
    const mounted = makeDeps();
    connectHarnessEventQueue(mounted);
    const onSettled = vi.fn();
    const submit = mountSubmit(root, mounted.deps);

    await submit.send(SESSION_ID, "plan this", [], {
      projectLocationReady: true,
      intent: "plan",
      onSettled,
    });
    const outcome = await settledOnce(onSettled);

    expect(outcome).toMatchObject({ status: "completed" });
    expect(sendTurn.mock.calls[0]?.[0]).toMatchObject({
      intent: "plan",
      text: expect.stringContaining("You are in plan mode"),
    });
    expect(
      mounted.sessionsRef.current[0]?.blocks.some(
        (entry) => entry.role === "plan" && entry.plan?.status === "ready",
      ),
    ).toBe(true);
  });

  it("adds a no-response notice to a completed turn with no prose", async () => {
    registerHarness(adapter({ sendTurn: vi.fn(async () => undefined) }));
    const mounted = makeDeps();
    const onSettled = vi.fn();
    const submit = mountSubmit(root, mounted.deps);

    await submit.send(SESSION_ID, "hello", [], {
      projectLocationReady: true,
      onSettled,
    });
    await settledOnce(onSettled);

    expect(
      mounted.sessionsRef.current[0]?.blocks.some(
        (entry) => entry.role === "system" && entry.text.trim().length > 0,
      ),
    ).toBe(true);
  });
});

describe("useSessionSubmit project location characterization", () => {
  it("retries after the project resolves and forwards projectLocationReady", async () => {
    const retry = vi.fn(async () => true);
    const mounted = makeDeps();
    mounted.deps.flows.submitAfterProjectSyncRef.current = retry;
    const submit = mountSubmit(root, mounted.deps);

    await expect(submit.send(SESSION_ID, "hello")).resolves.toBe(true);

    expect(synchronizeProjectLocation).toHaveBeenCalledWith("/project");
    expect(mounted.deps.flows.applyProjectLocationChange).not.toHaveBeenCalled();
    expect(retry).toHaveBeenCalledWith(
      SESSION_ID,
      "hello",
      [],
      expect.objectContaining({ projectLocationReady: true }),
    );
  });

  it("applies a moved project before retrying and reports a rejected retry", async () => {
    synchronizeProjectLocation.mockResolvedValue({
      path: "/moved/project",
      identity: "identity-1",
      moved: true,
    });
    const retry = vi.fn(async () => false);
    const mounted = makeDeps();
    mounted.deps.flows.submitAfterProjectSyncRef.current = retry;
    const onSettled = vi.fn();
    const submit = mountSubmit(root, mounted.deps);

    await expect(
      submit.send(SESSION_ID, "hello", [], { onSettled }),
    ).resolves.toBe(false);

    expect(mounted.deps.flows.applyProjectLocationChange).toHaveBeenCalledWith(
      "/project",
      "/moved/project",
    );
    expect(onSettled).toHaveBeenCalledWith(
      expect.objectContaining({ status: "failed", text: "" }),
    );
  });

  it("reports a failed project lookup and rejects the submit", async () => {
    synchronizeProjectLocation.mockRejectedValue(new Error("folder missing"));
    const mounted = makeDeps();
    const onSettled = vi.fn();
    const submit = mountSubmit(root, mounted.deps);

    await expect(
      submit.send(SESSION_ID, "hello", [], { onSettled }),
    ).resolves.toBe(false);

    expect(mounted.enqueueHarnessEvent).toHaveBeenCalledWith(SESSION_ID, {
      type: "session.error",
      message: "folder missing",
    });
    expect(onSettled).toHaveBeenCalledWith({
      status: "failed",
      text: "",
      error: "folder missing",
    });
    expect(mounted.flushHarnessEvents).toHaveBeenCalled();
  });
});
