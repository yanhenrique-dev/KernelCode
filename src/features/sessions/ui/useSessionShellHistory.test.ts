// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useSessionShellHistory } from "./useSessionShellHistory";

const state = vi.hoisted(() => ({
  messages: [] as unknown[],
  calls: 0,
}));

vi.mock("../../../integrations/harness/providers/opencode/opencode", () => ({
  listRecentOpenCodeSessionMessages: () => {
    state.calls += 1;
    return Promise.resolve(state.messages);
  },
}));

type Props = {
  cwd: string;
  sessionId: string;
  enabled: boolean;
  busy: boolean;
};

let latest: ReturnType<typeof useSessionShellHistory> | undefined;

function Probe({ cwd, sessionId, enabled, busy }: Props) {
  latest = useSessionShellHistory(cwd, sessionId, enabled, busy);
  return null;
}

const toolPart = (id: string, command: string, status = "completed") => ({
  type: "tool",
  id,
  callID: id,
  tool: "shell",
  state: { status, input: { command } },
});

const message = (id: string, createdAt: number, parts: unknown[]) => ({
  info: { id, time: { created: createdAt } },
  parts,
});

async function render(props: Props) {
  await act(async () => root.render(createElement(Probe, props)));
}

/** Flushes pending reads without advancing the poll interval. */
async function settle() {
  await act(async () => {});
}

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers();
  state.messages = [];
  state.calls = 0;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("reads the transcript once when the panel opens", async () => {
  state.messages = [message("m1", 10, [toolPart("a", "pnpm test")])];
  await render({ cwd: "/repo", sessionId: "s1", enabled: true, busy: false });
  await settle();

  expect(latest?.history.map((entry) => entry.command)).toEqual(["pnpm test"]);
  expect(latest?.loaded).toBe(true);
  expect(state.calls).toBe(1);
});

it("reads again on a cadence while the turn runs, without a reopen", async () => {
  state.messages = [message("m1", 10, [toolPart("a", "pnpm test")])];
  await render({ cwd: "/repo", sessionId: "s1", enabled: true, busy: false });
  await settle();
  expect(state.calls).toBe(1);

  // The turn starts: one immediate catch-up read, then the cadence.
  await render({ cwd: "/repo", sessionId: "s1", enabled: true, busy: true });
  await settle();
  expect(state.calls).toBe(2);

  // A command the agent ran mid-turn reaches the transcript.
  state.messages = [
    message("m1", 10, [toolPart("a", "pnpm test")]),
    message("m2", 20, [toolPart("b", "git status", "running")]),
  ];
  await act(async () => {
    await vi.advanceTimersByTimeAsync(3_000);
  });
  expect(state.calls).toBe(3);
  expect(latest?.history.map((entry) => entry.command)).toEqual([
    "git status",
    "pnpm test",
  ]);
  // A running tool part shows as running, not silently dropped.
  expect(latest?.history[0]?.status).toBe("running");

  // The cadence keeps going while the turn runs.
  await act(async () => {
    await vi.advanceTimersByTimeAsync(3_000);
  });
  expect(state.calls).toBe(4);
});

it("stops polling when the turn ends or the pane hides", async () => {
  state.messages = [message("m1", 10, [toolPart("a", "pnpm test")])];
  await render({ cwd: "/repo", sessionId: "s1", enabled: true, busy: true });
  await settle();
  const afterStart = state.calls;
  expect(afterStart).toBeGreaterThanOrEqual(1);

  await render({ cwd: "/repo", sessionId: "s1", enabled: true, busy: false });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(10_000);
  });
  expect(state.calls).toBe(afterStart);

  await render({ cwd: "/repo", sessionId: "s1", enabled: false, busy: true });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(10_000);
  });
  expect(state.calls).toBe(afterStart);
});

it("leaves state alone when a poll reads the same transcript", async () => {
  state.messages = [message("m1", 10, [toolPart("a", "pnpm test")])];
  await render({ cwd: "/repo", sessionId: "s1", enabled: true, busy: true });
  await settle();
  const first = latest?.history;
  expect(first).toHaveLength(1);

  await act(async () => {
    await vi.advanceTimersByTimeAsync(3_000);
  });
  expect(state.calls).toBeGreaterThanOrEqual(2);
  expect(latest?.history).toBe(first);
});
