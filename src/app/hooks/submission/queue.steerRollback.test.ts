import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TurnNotReadyError } from "../../../integrations/harness/core/types";
import {
  registerHarness,
  resetHarnessRegistryForTests,
} from "../../../integrations/harness/core/registry";
import {
  adapter,
  block,
  captureSets,
  deferred,
  session,
  SESSION_ID,
} from "../../../test/fixtures/sessionSubmission";
import type {
  QueuedMessage,
  Session,
} from "../../../features/sessions/model/session";
import type { SubmissionPlan } from "./types";
import { admitBusySubmission, type QueueSubmission } from "./queue";

const { prepareAttachmentsMock, preparePromptMock } = vi.hoisted(() => ({
  prepareAttachmentsMock: vi.fn(),
  preparePromptMock: vi.fn(),
}));

vi.mock(
  "../../../features/sessions/model/attachments",
  async (importOriginal) => {
    const actual =
      await importOriginal<
        typeof import("../../../features/sessions/model/attachments")
      >();
    return { ...actual, prepareAttachments: prepareAttachmentsMock };
  },
);

vi.mock(
  "../../../features/sessions/model/promptPreparation",
  async (importOriginal) => {
    const actual =
      await importOriginal<
        typeof import("../../../features/sessions/model/promptPreparation")
      >();
    return { ...actual, preparePrompt: preparePromptMock };
  },
);

function queued(overrides: Partial<QueuedMessage> = {}): QueuedMessage {
  return {
    id: "q1",
    text: "queued text",
    attachments: [],
    intent: "default",
    ...overrides,
  };
}

function plan(overrides: Partial<SubmissionPlan> = {}): SubmissionPlan {
  return {
    intent: "default",
    submittedText: "steer now",
    operatorCommand: { text: "", matched: false },
    mono: false,
    queuedMonoMessage: undefined,
    operatorAccess: false,
    monoFirstTurn: false,
    promptText: "steer now",
    rawCommand: false,
    ciContext: undefined,
    harnessText: "steer now",
    pendingSwitch: null,
    initialWorkCwd: "/project",
    createDraftWorktree: false,
    noteCard: undefined,
    handoffCard: undefined,
    isFirstTurn: false,
    placeholderTitle: false,
    titleSeed: "",
    visible: [],
    card: undefined,
    visibleText: "",
    cards: {},
    live: true,
    queuedHandoff: null,
    ...overrides,
  };
}

function makeInput(options: { queuedRow?: boolean } = {}) {
  const row = queued();
  const current: Session = session({
    busy: true,
    turnReady: true,
    queueStatus: "active",
    blocks: [
      block({ id: "u0", text: "earlier question" }),
      block({ id: "a0", role: "assistant", text: "earlier answer" }),
    ],
    ...(options.queuedRow === false
      ? {}
      : { queuedMessages: [row], queueStatus: "active" }),
  });
  const captured = captureSets([current]);
  const input: QueueSubmission = {
    sessionId: SESSION_ID,
    text: "steer now",
    attachments: [],
    options:
      options.queuedRow === false
        ? { followUpBehavior: "steer" }
        : { queuedMessageId: row.id, followUpBehavior: "steer" },
    current,
    plan: plan(),
    sessionsRef: captured.sessionsRef,
    setSessions: captured.setSessions,
    turnGen: { current: new Map([[SESSION_ID, 1]]) },
    enqueueHarnessEvent: vi.fn(),
    flushHarnessEvents: vi.fn(),
    dismissNoticesForContinuedSession: vi.fn(),
  };
  return { input, captured, row };
}

function latest(captured: ReturnType<typeof captureSets>): Session {
  return captured.sessionsRef.current[0]!;
}

beforeEach(() => {
  resetHarnessRegistryForTests();
  prepareAttachmentsMock.mockReset();
  prepareAttachmentsMock.mockResolvedValue([]);
  preparePromptMock.mockReset();
  preparePromptMock.mockResolvedValue({ text: "prepared", skillIds: [] });
});

afterEach(() => {
  resetHarnessRegistryForTests();
  vi.unstubAllGlobals();
});

describe("busy steer rollback (F1-03)", () => {
  it("removes the optimistic block and restores the row when the turn changes during attachment preparation", async () => {
    const steerTurn = vi.fn(async () => undefined);
    registerHarness(adapter({ steerTurn }));
    const { input, captured } = makeInput();
    const gen = input.turnGen.current.get(SESSION_ID)!;

    expect(admitBusySubmission(input)).toEqual({
      matched: true,
      acceptance: true,
    });
    expect(latest(captured).blocks).toHaveLength(3);
    expect(latest(captured).queuedMessages).toBeUndefined();

    input.turnGen.current.set(SESSION_ID, gen + 1);
    await vi.waitFor(() => {
      const current = latest(captured);
      expect(current.blocks).toHaveLength(2);
      expect(current.queuedMessages).toEqual([input.current.queuedMessages![0]]);
      expect(current.queuedMessages?.[0]?.error).toBeUndefined();
    });
    expect(steerTurn).not.toHaveBeenCalled();
    expect(input.enqueueHarnessEvent).not.toHaveBeenCalled();
    expect(input.flushHarnessEvents).not.toHaveBeenCalled();
  });

  it("removes the optimistic block and restores the row when the turn changes during prompt preparation", async () => {
    const steerTurn = vi.fn(async () => undefined);
    registerHarness(adapter({ steerTurn }));
    const prompt = deferred<{ text: string; skillIds: string[] }>();
    preparePromptMock.mockReturnValue(prompt.promise);
    const { input, captured } = makeInput();
    const gen = input.turnGen.current.get(SESSION_ID)!;

    expect(admitBusySubmission(input)).toEqual({
      matched: true,
      acceptance: true,
    });
    await vi.waitFor(() => expect(preparePromptMock).toHaveBeenCalledTimes(1));
    expect(latest(captured).blocks).toHaveLength(3);

    input.turnGen.current.set(SESSION_ID, gen + 1);
    prompt.resolve({ text: "prepared", skillIds: [] });
    await vi.waitFor(() => {
      const current = latest(captured);
      expect(current.blocks).toHaveLength(2);
      expect(current.queuedMessages?.[0]?.id).toBe("q1");
      expect(current.queuedMessages?.[0]?.error).toBeUndefined();
    });
    expect(steerTurn).not.toHaveBeenCalled();
    expect(input.enqueueHarnessEvent).not.toHaveBeenCalled();
  });

  it("drops the ghost block and clears turnReady when the provider defers", async () => {
    const steerTurn = vi.fn(async () => {
      throw new TurnNotReadyError("turn not ready");
    });
    registerHarness(adapter({ steerTurn }));
    const { input, captured } = makeInput();

    expect(admitBusySubmission(input)).toEqual({
      matched: true,
      acceptance: true,
    });
    await vi.waitFor(() => expect(steerTurn).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => {
      const current = latest(captured);
      expect(current.blocks).toHaveLength(2);
      expect(current.turnReady).toBe(false);
      expect(current.queuedMessages?.[0]).toMatchObject({ id: "q1" });
      expect(current.queuedMessages?.[0]?.error).toBeUndefined();
    });
    expect(input.enqueueHarnessEvent).not.toHaveBeenCalled();
    expect(input.flushHarnessEvents).not.toHaveBeenCalled();
  });

  it("pauses the queue and reports a non-Error rejection on the row", async () => {
    const steerTurn = vi.fn(async () => {
      throw "provider lost";
    });
    registerHarness(adapter({ steerTurn }));
    const { input, captured } = makeInput();

    expect(admitBusySubmission(input)).toEqual({
      matched: true,
      acceptance: true,
    });
    await vi.waitFor(() => expect(steerTurn).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => {
      const current = latest(captured);
      expect(current.blocks).toHaveLength(2);
      expect(current.queueStatus).toBe("paused");
      expect(current.queuedMessages?.[0]).toMatchObject({
        id: "q1",
        error: "opencode could not steer the active turn",
      });
    });
    expect(input.enqueueHarnessEvent).toHaveBeenCalledWith(SESSION_ID, {
      type: "session.error",
      message: "opencode could not steer the active turn",
    });
    expect(input.flushHarnessEvents).toHaveBeenCalled();
  });

  it("keeps the optimistic block and the dequeued row after a confirmed steer", async () => {
    const steer = deferred<void>();
    let settled = false;
    const steerTurn = vi.fn(async () => {
      await steer.promise;
      settled = true;
    });
    registerHarness(adapter({ steerTurn }));
    const { input, captured } = makeInput();

    expect(admitBusySubmission(input)).toEqual({
      matched: true,
      acceptance: true,
    });
    await vi.waitFor(() => expect(steerTurn).toHaveBeenCalledTimes(1));
    expect(latest(captured).blocks).toHaveLength(3);
    expect(latest(captured).queuedMessages).toBeUndefined();

    steer.resolve(undefined);
    await vi.waitFor(() => expect(settled).toBe(true));
    expect(latest(captured).blocks).toHaveLength(3);
    expect(latest(captured).queuedMessages).toBeUndefined();
    expect(input.enqueueHarnessEvent).not.toHaveBeenCalled();
  });

  it("removes the optimistic block when a non-queued steer goes stale", async () => {
    const steerTurn = vi.fn(async () => undefined);
    registerHarness(adapter({ steerTurn }));
    const { input, captured } = makeInput({ queuedRow: false });
    const gen = input.turnGen.current.get(SESSION_ID)!;

    expect(admitBusySubmission(input)).toEqual({
      matched: true,
      acceptance: true,
    });
    expect(latest(captured).blocks).toHaveLength(3);

    input.turnGen.current.set(SESSION_ID, gen + 1);
    await vi.waitFor(() => {
      expect(latest(captured).blocks).toHaveLength(2);
      expect(latest(captured).queuedMessages).toBeUndefined();
    });
    expect(steerTurn).not.toHaveBeenCalled();
  });
});
