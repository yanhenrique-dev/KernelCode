import { afterEach, expect, it, vi } from "vitest";

vi.mock("../../../platform/tauri/invoke", () => ({
  invoke: vi.fn(),
  isTauri: () => false,
}));

import {
  applyHarnessRuntimeMode,
  canCompactHarnessContext,
  canQueueHarnessTurn,
  canRewindHarnessLastTurn,
  canSteerHarness,
  cancelHarnessTurn,
  compactHarnessContext,
  keepHarnessQuestionOpen,
  queueHarnessTurn,
  registerHarness,
  resetHarnessIdlePark,
  resetHarnessRegistryForTests,
  respondHarnessApproval,
  respondHarnessQuestion,
  rewindHarnessLastTurn,
  runHarnessCommand,
  sendHarnessTurn,
  steerHarnessTurn,
  type HarnessAdapter,
} from "./registry";

afterEach(() => {
  resetHarnessRegistryForTests();
  resetHarnessIdlePark();
});

function adapter(overrides: Partial<HarnessAdapter> = {}): HarnessAdapter {
  return {
    id: "opencode",
    live: true,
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

const state = {
  sessionId: "s1",
  cwd: "/repo",
  model: "opencode:model",
  runtimeMode: "full-access" as const,
};

it("gates the steer, compact, rewind and queue capabilities", async () => {
  expect(canSteerHarness("opencode")).toBe(false);
  expect(canCompactHarnessContext("opencode")).toBe(false);
  expect(canRewindHarnessLastTurn("opencode")).toBe(false);
  expect(canQueueHarnessTurn({ harness: "opencode", ...state })).toBe(false);

  registerHarness(adapter());
  expect(canSteerHarness("opencode")).toBe(true);
  expect(canCompactHarnessContext("opencode")).toBe(false);
  expect(canRewindHarnessLastTurn("opencode")).toBe(false);
  expect(canQueueHarnessTurn({ harness: "opencode", ...state })).toBe(false);

  resetHarnessRegistryForTests();
  registerHarness(
    adapter({
      live: false,
      compactContext: vi.fn(async () => undefined),
      rewindLastTurn: vi.fn(async () => ({ submitted: true })),
      queueTurn: vi.fn(async () => "m1"),
      canQueueTurn: () => true,
    }),
  );
  expect(canSteerHarness("opencode")).toBe(false);
  expect(canCompactHarnessContext("opencode")).toBe(false);
  expect(canRewindHarnessLastTurn("opencode")).toBe(false);
  expect(canQueueHarnessTurn({ harness: "opencode", ...state })).toBe(false);

  resetHarnessRegistryForTests();
  registerHarness(
    adapter({
      compactContext: vi.fn(async () => undefined),
      rewindLastTurn: vi.fn(async () => ({ submitted: true })),
      queueTurn: vi.fn(async () => "m1"),
      canQueueTurn: () => true,
    }),
  );
  expect(canSteerHarness("opencode")).toBe(true);
  expect(canCompactHarnessContext("opencode")).toBe(true);
  expect(canRewindHarnessLastTurn("opencode")).toBe(true);
  expect(canQueueHarnessTurn({ harness: "opencode", ...state })).toBe(true);

  resetHarnessRegistryForTests();
  registerHarness(adapter({ canSteer: false }));
  expect(canSteerHarness("opencode")).toBe(false);
});

it("forwards approvals, questions and question keeps", () => {
  const respondApproval = vi.fn();
  const respondQuestion = vi.fn();
  const keepQuestionOpen = vi.fn();
  registerHarness(adapter({ respondApproval, respondQuestion, keepQuestionOpen }));
  const reply = { answers: [] } as never;

  respondHarnessApproval("opencode", "s1", 1, "allow");
  respondHarnessQuestion("opencode", "s1", 2, reply);
  keepHarnessQuestionOpen("opencode", "s1", 2);

  expect(respondApproval).toHaveBeenCalledWith("s1", 1, "allow");
  expect(respondQuestion).toHaveBeenCalledWith("s1", 2, reply);
  expect(keepQuestionOpen).toHaveBeenCalledWith("s1", 2);

  resetHarnessRegistryForTests();
  registerHarness(adapter());
  expect(() => respondHarnessQuestion("opencode", "s1", 2, reply)).not.toThrow();
  expect(() => keepHarnessQuestionOpen("opencode", "s1", 2)).not.toThrow();
  expect(() => respondHarnessApproval("opencode", "s1", 1, "allow")).not.toThrow();
});


it("cancels only a live session and ignores an unregistered harness", async () => {
  const cancelTurn = vi.fn(async () => undefined);
  registerHarness(adapter({ cancelTurn }));
  await cancelHarnessTurn("opencode", "s1");
  expect(cancelTurn).toHaveBeenCalledWith("s1");

  const offlineCancel = vi.fn(async () => undefined);
  resetHarnessRegistryForTests();
  registerHarness(adapter({ live: false, cancelTurn: offlineCancel }));
  await cancelHarnessTurn("opencode", "s1");
  expect(offlineCancel).not.toHaveBeenCalled();

  resetHarnessRegistryForTests();
  await expect(cancelHarnessTurn("opencode", "s1")).resolves.toBeUndefined();
});

it("rejects native commands for an adapter that does not support them", async () => {
  await expect(
    runHarnessCommand({
      harness: "opencode",
      ...state,
      command: { name: "goal", text: "clear" },
      onEvent: () => {},
    }),
  ).rejects.toThrow("opencode does not support native commands");

  registerHarness(adapter());
  await expect(
    runHarnessCommand({
      harness: "opencode",
      ...state,
      command: { name: "goal", text: "clear" },
      onEvent: () => {},
    }),
  ).rejects.toThrow("opencode does not support native commands");
});

it("applies a runtime mode only when the adapter implements it", async () => {
  await expect(
    applyHarnessRuntimeMode({
      harness: "opencode",
      sessionId: "s1",
      runtimeMode: "full-access",
    }),
  ).resolves.toBe(false);

  const applyRuntimeMode = vi.fn(async () => false);
  registerHarness(adapter({ applyRuntimeMode }));
  await expect(
    applyHarnessRuntimeMode({
      harness: "opencode",
      sessionId: "s1",
      runtimeMode: "full-access",
    }),
  ).resolves.toBe(false);
  expect(applyRuntimeMode).toHaveBeenCalledWith({
    harness: "opencode",
    sessionId: "s1",
    runtimeMode: "full-access",
  });
});

it("rejects a turn for an unregistered or offline harness", async () => {
  const input = {
    harness: "opencode" as const,
    ...state,
    text: "hi",
    onEvent: () => {},
  };
  await expect(sendHarnessTurn(input)).rejects.toThrow(
    'No harness adapter registered for "opencode"',
  );

  registerHarness(adapter({ live: false }));
  await expect(sendHarnessTurn(input)).rejects.toThrow(
    "opencode is not connected yet",
  );
});

it("marks the turn ready before calling the caller's accepted hook", async () => {
  const order: string[] = [];
  const sendTurn = vi.fn(async (input: { onAccepted?: () => void }) => {
    input.onAccepted?.();
  });
  registerHarness(adapter({ sendTurn }));

  await sendHarnessTurn({
    harness: "opencode",
    ...state,
    text: "hi",
    onEvent: (event) => order.push(event.type),
    onAccepted: () => order.push("accepted"),
  });

  expect(order).toEqual(["turn.ready", "accepted"]);
});

it("compacts only through a live adapter that supports it", async () => {
  const compactInput = {
    harness: "opencode" as const,
    ...state,
    onEvent: () => {},
  };
  await expect(
    compactHarnessContext(compactInput),
  ).rejects.toThrow('No harness adapter registered for "opencode"');

  registerHarness(adapter());
  await expect(
    compactHarnessContext(compactInput),
  ).rejects.toThrow("opencode does not support manual compaction");

  const compactContext = vi.fn(async () => undefined);
  resetHarnessRegistryForTests();
  registerHarness(adapter({ compactContext }));
  await compactHarnessContext(compactInput);
  expect(compactContext).toHaveBeenCalledWith(compactInput);

  resetHarnessRegistryForTests();
  registerHarness(adapter({ live: false, compactContext }));
  await expect(
    compactHarnessContext(compactInput),
  ).rejects.toThrow("opencode is not connected yet");
});

it("rewinds only through a live adapter that supports it", async () => {
  const rewindInput = {
    harness: "opencode" as const,
    ...state,
    onEvent: () => {},
  };
  await expect(
    rewindHarnessLastTurn(rewindInput),
  ).rejects.toThrow('No harness adapter registered for "opencode"');

  registerHarness(adapter());
  await expect(
    rewindHarnessLastTurn(rewindInput),
  ).rejects.toThrow("opencode does not support editing the last message");

  const rewindLastTurn = vi.fn(async () => ({ submitted: true }));
  resetHarnessRegistryForTests();
  registerHarness(adapter({ rewindLastTurn }));
  await expect(rewindHarnessLastTurn(rewindInput)).resolves.toEqual({
    submitted: true,
  });
  expect(rewindLastTurn).toHaveBeenCalledWith(rewindInput);
});

it("steers through the live adapter and rejects an offline one", async () => {
  await expect(
    steerHarnessTurn({ harness: "opencode", ...state, text: "adjust" }),
  ).rejects.toThrow('No harness adapter registered for "opencode"');

  const steerTurn = vi.fn(async () => undefined);
  registerHarness(adapter({ steerTurn }));
  await steerHarnessTurn({ harness: "opencode", ...state, text: "adjust" });
  expect(steerTurn).toHaveBeenCalledWith({
    harness: "opencode",
    ...state,
    text: "adjust",
  });

  resetHarnessRegistryForTests();
  registerHarness(adapter({ live: false, steerTurn: vi.fn() }));
  await expect(
    steerHarnessTurn({ harness: "opencode", ...state, text: "adjust" }),
  ).rejects.toThrow("opencode is not connected yet");
});

it("rejects a queued follow-up when the provider cannot take it", async () => {
  await expect(
    queueHarnessTurn({ harness: "opencode", ...state, text: "next" }),
  ).rejects.toThrow("opencode cannot queue a follow-up while it works");

  registerHarness(adapter());
  await expect(
    queueHarnessTurn({ harness: "opencode", ...state, text: "next" }),
  ).rejects.toThrow("opencode cannot queue a follow-up while it works");

  registerHarness(adapter({ live: false, queueTurn: vi.fn(async () => "m1") }));
  await expect(
    queueHarnessTurn({ harness: "opencode", ...state, text: "next" }),
  ).rejects.toThrow("opencode cannot queue a follow-up while it works");
});
