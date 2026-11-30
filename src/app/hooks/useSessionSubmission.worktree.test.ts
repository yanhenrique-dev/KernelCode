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

describe("useSessionSubmit draft worktree characterization", () => {
  it("creates the workspace before sending and pins the project", async () => {
    const tree = {
      path: "/project/wt/s1",
      branch: "mc/tmp",
      head: "abc",
      isMain: false,
      locked: false,
      prunable: false,
      missing: false,
      dirty: null,
      unpushed: null,
      sessionIds: [],
    };
    invokeMock.mockImplementation(async (command: string) => {
      if (command === "git_worktree_create") return tree;
      if (command === "app_cli_path") return "/usr/bin/kernelcode";
      return undefined;
    });
    let sent: SendTurnInput | undefined;
    const sendTurn = vi.fn(async (input: SendTurnInput) => {
      sent = input;
      input.onEvent({ type: "message.delta", text: "done" });
      input.onEvent({ type: "message.completed" });
    });
    registerHarness(adapter({ sendTurn }));
    const mounted = makeDeps([
      session({ workspaceMode: "worktree", worktreeBase: "main" }),
    ]);
    const onSettled = vi.fn();
    const submit = mountSubmit(root, mounted.deps);

    await submit.send(SESSION_ID, "hello", [], {
      projectLocationReady: true,
      onSettled,
    });
    await waitFor(() => expect(onSettled).toHaveBeenCalledTimes(1));

    expect(invokeArgs("git_worktree_create")).toMatchObject({
      cwd: "/project",
      base: "main",
      existing: false,
    });
    expect(mounted.sessionsRef.current[0]).toMatchObject({
      worktreeCwd: tree.path,
      branch: tree.branch,
      worktreePreparing: undefined,
      workspaceMode: undefined,
    });
    expect(mounted.deps.workspace.workspacePins.current.get(SESSION_ID)).toBe(
      "/project",
    );
    await waitFor(() => expect(sendTurn).toHaveBeenCalledTimes(1));
    expect(sent).toMatchObject({ cwd: tree.path });
    expect(onSettled).toHaveBeenCalledWith(
      expect.objectContaining({ status: "completed" }),
    );
  });

  it("reports a worktree failure before the turn and clears preparing", async () => {
    invokeMock.mockImplementation(async (command: string) => {
      if (command === "git_worktree_create") throw new Error("not a repo");
      return undefined;
    });
    const sendTurn = vi.fn(async () => undefined);
    registerHarness(adapter({ sendTurn }));
    const mounted = makeDeps([session({ workspaceMode: "worktree" })]);
    const onSettled = vi.fn();
    const submit = mountSubmit(root, mounted.deps);

    await submit.send(SESSION_ID, "hello", [], {
      projectLocationReady: true,
      onSettled,
    });
    await waitFor(() => expect(onSettled).toHaveBeenCalledTimes(1));

    expect(sendTurn).not.toHaveBeenCalled();
    expect(mounted.enqueueHarnessEvent).toHaveBeenCalledWith(SESSION_ID, {
      type: "session.error",
      message: "not a repo",
    });
    expect(onSettled).toHaveBeenCalledWith({
      status: "failed",
      text: "",
      error: "not a repo",
    });
    const updated = mounted.sessionsRef.current[0]!;
    expect(updated.worktreePreparing).toBeUndefined();
    expect(updated.busy).toBe(false);
  });
});
