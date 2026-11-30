import { afterEach, expect, it, vi } from "vitest";

vi.mock("../../../platform/tauri/invoke", () => ({
  invoke: vi.fn(),
  isTauri: () => false,
}));

import {
  applyHarnessRuntimeMode,
  canQueueHarnessTurn,
  getHarness,
  isLiveHarness,
  listHarnesses,
  queueHarnessTurn,
  registerHarness,
  requireHarness,
  resetHarnessIdlePark,
  resetHarnessRegistryForTests,
  runHarnessCommand,
  sendHarnessTurn,
  type HarnessAdapter,
} from "./registry";

afterEach(() => {
  resetHarnessRegistryForTests();
  // A settled turn schedules an idle-park timer; do not leak it into the next test.
  resetHarnessIdlePark();
});

function adapter(overrides: Partial<HarnessAdapter> = {}): HarnessAdapter {
  return {
    id: "opencode",
    live: true,
    sendTurn: vi.fn(async () => undefined),
    steerTurn: async () => undefined,
    cancelTurn: async () => undefined,
    respondApproval: () => {},
    stopSession: async () => undefined,
    forgetSession: async () => undefined,
    bindSession: () => {},
    ...overrides,
  };
}

const state = {
  sessionId: "s1",
  cwd: "/repo",
  model: "opencode:deepseek-official/deepseek-v4-flash",
  runtimeMode: "full-access" as const,
};

it("gates the native queue on the adapter capability", () => {
  registerHarness(adapter());
  expect(canQueueHarnessTurn({ harness: "opencode", ...state })).toBe(false);

  resetHarnessRegistryForTests();
  registerHarness(
    adapter({
      canQueueTurn: () => true,
      queueTurn: async () => "m1",
    }),
  );
  expect(canQueueHarnessTurn({ harness: "opencode", ...state })).toBe(true);
});

it("admits the follow-up without waiting for the active turn", async () => {
  let release!: () => void;
  const sendTurn = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        release = resolve;
      }),
  );
  const queueTurn = vi.fn(async (_input: unknown) => "m1");
  registerHarness(
    adapter({ sendTurn, canQueueTurn: () => true, queueTurn }),
  );

  const sending = sendHarnessTurn({
    harness: "opencode",
    ...state,
    text: "first",
    onEvent: () => {},
  });
  await vi.waitFor(() => expect(sendTurn).toHaveBeenCalledTimes(1));

  await expect(
    queueHarnessTurn({ harness: "opencode", ...state, text: "second" }),
  ).resolves.toBe("m1");
  expect(queueTurn).toHaveBeenCalledTimes(1);
  expect(sendTurn).toHaveBeenCalledTimes(1);

  release();
  await sending;
});

it("runs a native command without waiting for the active turn", async () => {
  let release!: () => void;
  const sendTurn = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        release = resolve;
      }),
  );
  const runCommand = vi.fn(async (_input: unknown) => undefined);
  registerHarness(adapter({ sendTurn, runCommand }));

  const sending = sendHarnessTurn({
    harness: "opencode",
    ...state,
    text: "first",
    onEvent: () => {},
  });
  await vi.waitFor(() => expect(sendTurn).toHaveBeenCalledTimes(1));

  await runHarnessCommand({
    harness: "opencode",
    ...state,
    command: { name: "goal", text: "clear" },
    onEvent: () => {},
  });
  expect(runCommand).toHaveBeenCalledTimes(1);
  expect(runCommand.mock.calls[0][0]).toMatchObject({
    command: { name: "goal", text: "clear" },
  });

  release();
  await sending;
});

it("applies a runtime mode without opening a turn", async () => {
  const applyRuntimeMode = vi.fn(async (_input: unknown) => true);
  registerHarness(adapter({ applyRuntimeMode }));

  await expect(
    applyHarnessRuntimeMode({
      harness: "opencode",
      sessionId: "s1",
      runtimeMode: "full-access",
    }),
  ).resolves.toBe(true);
  expect(applyRuntimeMode).toHaveBeenCalledWith(
    expect.objectContaining({ sessionId: "s1", runtimeMode: "full-access" }),
  );
});

it("replaces a duplicate registration instead of listing it twice", () => {
  registerHarness(adapter());
  registerHarness(adapter({ live: false }));

  expect(listHarnesses()).toHaveLength(1);
  expect(getHarness("opencode")?.live).toBe(false);
  expect(isLiveHarness("opencode")).toBe(false);
});

it("throws when a turn targets an unregistered harness", () => {
  expect(() => requireHarness("opencode")).toThrow(
    'No harness adapter registered for "opencode"',
  );
});
