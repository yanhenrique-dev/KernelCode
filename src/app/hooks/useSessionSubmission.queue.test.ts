// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SteerTurnInput } from "../../integrations/harness/core/types";
import { TurnNotReadyError } from "../../integrations/harness/core/types";
import {
  registerHarness,
  resetHarnessRegistryForTests,
} from "../../integrations/harness/core/registry";
import { saveLocale } from "../../shared/lib/locale";
import {
  adapter,
  block,
  deferred,
  makeDeps,
  mountSubmit,
  session,
  SESSION_ID,
} from "../../test/fixtures/sessionSubmission";
import { createMono, updateMono } from "../../features/monos/model/mono";
import type {
  Attachment,
  QueuedMessage,
  Session,
} from "../../features/sessions/model/session";

const { invokeMock } = vi.hoisted(() => ({ invokeMock: vi.fn() }));

vi.mock("../../platform/tauri/invoke", () => ({
  invoke: invokeMock,
  isTauri: () => false,
  convertFileSrc: (path: string) => path,
}));

let root: Root;
let container: HTMLDivElement;

async function waitFor(assertion: () => void): Promise<void> {
  await act(async () => {
    await vi.waitFor(assertion, { timeout: 2_000 });
  });
}

function attachment(overrides: Partial<Attachment> = {}): Attachment {
  return {
    id: "a1",
    name: "notes.txt",
    mimeType: "text/plain",
    kind: "file",
    size: 12,
    ...overrides,
  };
}

function queuedMessage(overrides: Partial<QueuedMessage> = {}): QueuedMessage {
  return {
    id: "q1",
    text: "first queued",
    attachments: [],
    intent: "default",
    ...overrides,
  };
}

function monoSession(overrides: Partial<Session> = {}): Session {
  const mono = createMono([]);
  updateMono(mono.id, (current) => ({ ...current, sessionId: SESSION_ID }));
  return session({
    busy: true,
    turnReady: true,
    blocks: [
      block({ id: "u0", text: "earlier question" }),
      block({ id: "a0", role: "assistant", text: "earlier answer" }),
    ],
    ...overrides,
  });
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.clear();
  saveLocale("en");
  resetHarnessRegistryForTests();
  invokeMock.mockReset();
  invokeMock.mockResolvedValue(undefined);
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

describe("useSessionSubmit native queue characterization", () => {
  it("keeps an admitted row visible and records the provider admission id", async () => {
    const admission = deferred<string>();
    const queueTurn = vi.fn(async (_input: unknown) => admission.promise);
    registerHarness(
      adapter({
        canSteer: false,
        canQueueTurn: () => true,
        queueTurn,
      }),
    );
    const mounted = makeDeps([session({ busy: true })]);
    const onSettled = vi.fn();
    const submit = mountSubmit(root, mounted.deps);

    await expect(
      submit.send(SESSION_ID, "queue natively", [], {
        projectLocationReady: true,
        onSettled,
      }),
    ).resolves.toBe(true);

    const row = mounted.sessionsRef.current[0]!.queuedMessages?.[0];
    expect(row).toMatchObject({
      text: "queue natively",
      admitted: true,
    });
    expect(row?.admittedBlock).toMatchObject({
      role: "user",
      text: "queue natively",
    });
    expect(
      mounted.sessionsRef.current[0]!.blocks.some(
        (entry) => entry.role === "user" && entry.text === "queue natively",
      ),
    ).toBe(false);
    expect(mounted.dismissNoticesForContinuedSession).toHaveBeenCalledWith(
      SESSION_ID,
    );
    expect(onSettled).not.toHaveBeenCalled();

    await waitFor(() => expect(queueTurn).toHaveBeenCalledTimes(1));
    expect(queueTurn.mock.calls[0]?.[0]).toMatchObject({
      sessionId: SESSION_ID,
      cwd: "/project",
      text: "queue natively",
      attachments: [],
    });

    admission.resolve("provider-message-1");
    await waitFor(() =>
      expect(
        mounted.sessionsRef.current[0]?.queuedMessages?.[0]?.admittedId,
      ).toBe("provider-message-1"),
    );

    const duplicate = await submit.send(SESSION_ID, "queue natively", [], {
      projectLocationReady: true,
      queuedMessageId: row!.id,
      followUpBehavior: "steer",
    });
    expect(duplicate).toBe(false);
    expect(queueTurn).toHaveBeenCalledTimes(1);
  });

  it("pauses the queue and reports an admission failure", async () => {
    const queueTurn = vi.fn(async () => {
      throw new Error("provider refused");
    });
    registerHarness(
      adapter({
        canSteer: false,
        canQueueTurn: () => true,
        queueTurn,
      }),
    );
    const mounted = makeDeps([session({ busy: true })]);
    const submit = mountSubmit(root, mounted.deps);

    await submit.send(SESSION_ID, "queue natively", [], {
      projectLocationReady: true,
    });
    await waitFor(() =>
      expect(mounted.enqueueHarnessEvent).toHaveBeenCalledWith(SESSION_ID, {
        type: "session.error",
        message: "provider refused",
      }),
    );

    const updated = mounted.sessionsRef.current[0]!;
    expect(updated.queueStatus).toBe("paused");
    expect(updated.queuedMessages?.[0]).toMatchObject({
      admitted: false,
      error: "provider refused",
    });
  });
});

describe("useSessionSubmit local queue characterization", () => {
  it("dequeues the dispatched row and dismisses notices once", async () => {
    const sendTurn = vi.fn(async () => undefined);
    registerHarness(adapter({ sendTurn }));
    const row = queuedMessage({ id: "local-1", text: "queued text" });
    const mounted = makeDeps([
      session({
        queuedMessages: [row],
        queueStatus: "active",
      }),
    ]);
    const onSettled = vi.fn();
    const submit = mountSubmit(root, mounted.deps);

    await expect(
      submit.send(SESSION_ID, "queued text", [], {
        projectLocationReady: true,
        queuedMessageId: row.id,
        onSettled,
      }),
    ).resolves.toBe(true);
    await waitFor(() => expect(onSettled).toHaveBeenCalledTimes(1));

    const updated = mounted.sessionsRef.current[0]!;
    expect(updated.queuedMessages).toBeUndefined();
    expect(updated.queueStatus).toBeUndefined();
    expect(updated.blocks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ role: "user", text: "queued text" }),
      ]),
    );
    expect(mounted.dismissNoticesForContinuedSession).toHaveBeenCalledTimes(1);
    expect(sendTurn).toHaveBeenCalledTimes(1);
  });
});

describe("useSessionSubmit steer characterization", () => {
  it("appends the user block and steers with text and attachments", async () => {
    const steer = deferred<void>();
    let steered: SteerTurnInput | undefined;
    const steerTurn = vi.fn(async (input: SteerTurnInput) => {
      steered = input;
      await steer.promise;
    });
    registerHarness(adapter({ steerTurn }));
    const file = attachment();
    const mounted = makeDeps([session({ busy: true, turnReady: true })]);
    const submit = mountSubmit(root, mounted.deps);

    await expect(
      submit.send(SESSION_ID, "steer now", [file], {
        projectLocationReady: true,
        followUpBehavior: "steer",
      }),
    ).resolves.toBe(true);

    const optimistic = mounted.sessionsRef.current[0]!;
    expect(optimistic.blocks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          role: "user",
          text: "steer now",
          attachments: [expect.objectContaining({ id: file.id })],
        }),
      ]),
    );
    expect(mounted.dismissNoticesForContinuedSession).toHaveBeenCalledWith(
      SESSION_ID,
    );

    await waitFor(() => expect(steerTurn).toHaveBeenCalledTimes(1));
    expect(steered).toMatchObject({
      sessionId: SESSION_ID,
      cwd: "/project",
      text: "steer now",
      attachments: [expect.objectContaining({ id: file.id })],
    });
    expect(steerTurn.mock.calls[0]?.[0]).not.toHaveProperty("intent");
    steer.resolve(undefined);
    await act(async () => {
      await Promise.resolve();
    });
  });

  it("returns a rejected queued steer to the queue and drops the ghost block", async () => {
    const steerTurn = vi.fn(async () => {
      throw new Error("provider lost");
    });
    registerHarness(adapter({ steerTurn }));
    const row = queuedMessage({ id: "q1", text: "steer queued" });
    const initialBlocks = [
      block({ id: "u0", text: "earlier question" }),
      block({ id: "a0", role: "assistant", text: "earlier answer" }),
    ];
    const mounted = makeDeps([
      session({
        busy: true,
        turnReady: true,
        queueStatus: "active",
        blocks: initialBlocks,
        queuedMessages: [row],
      }),
    ]);
    const submit = mountSubmit(root, mounted.deps);

    await expect(
      submit.send(SESSION_ID, row.text, [], {
        projectLocationReady: true,
        queuedMessageId: row.id,
        followUpBehavior: "steer",
      }),
    ).resolves.toBe(true);
    await waitFor(() =>
      expect(mounted.sessionsRef.current[0]!.queueStatus).toBe("paused"),
    );

    const updated = mounted.sessionsRef.current[0]!;
    expect(updated.queuedMessages?.[0]).toMatchObject({
      id: "q1",
      text: "steer queued",
      error: "provider lost",
    });
    expect(updated.blocks).toEqual(initialBlocks);
    expect(mounted.enqueueHarnessEvent).toHaveBeenCalledWith(SESSION_ID, {
      type: "session.error",
      message: "provider lost",
    });
  });

  it("refuses to steer a harness without live follow-ups and leaves no block", async () => {
    const steerTurn = vi.fn(async () => undefined);
    registerHarness(adapter({ canSteer: false, steerTurn }));
    const mounted = makeDeps([session({ busy: true, turnReady: true })]);
    const before = mounted.sessionsRef.current[0]!.blocks;
    const submit = mountSubmit(root, mounted.deps);

    await expect(
      submit.send(SESSION_ID, "steer now", [], {
        projectLocationReady: true,
        followUpBehavior: "steer",
      }),
    ).resolves.toBe(false);

    expect(steerTurn).not.toHaveBeenCalled();
    expect(mounted.sessionsRef.current[0]!.blocks).toEqual(before);
    expect(mounted.enqueueHarnessEvent).toHaveBeenCalledWith(SESSION_ID, {
      type: "status",
      text: expect.any(String),
    });
    expect(mounted.flushHarnessEvents).toHaveBeenCalled();
  });
});

describe("useSessionSubmit Mono queued steer characterization", () => {
  it("delivers the queue head and refuses a later row from overtaking it", async () => {
    const steerTurn = vi.fn(async (_input: unknown) => undefined);
    registerHarness(adapter({ steerTurn }));
    const first = queuedMessage({ id: "q1", text: "first queued" });
    const second = queuedMessage({ id: "q2", text: "second queued" });
    const mounted = makeDeps([
      monoSession({ queuedMessages: [first, second] }),
    ]);
    const submit = mountSubmit(root, mounted.deps);

    await expect(
      submit.send(SESSION_ID, second.text, [], {
        projectLocationReady: true,
        queuedMessageId: second.id,
        followUpBehavior: "steer",
      }),
    ).resolves.toBe(false);
    expect(steerTurn).not.toHaveBeenCalled();

    await expect(
      submit.send(SESSION_ID, first.text, [], {
        projectLocationReady: true,
        queuedMessageId: first.id,
        followUpBehavior: "steer",
      }),
    ).resolves.toBe(true);
    await waitFor(() => expect(steerTurn).toHaveBeenCalledTimes(1));

    expect(steerTurn.mock.calls[0]?.[0]).toMatchObject({
      sessionId: SESSION_ID,
      text: "first queued",
    });
    const updated = mounted.sessionsRef.current[0]!;
    expect(updated.queuedMessages?.map((entry) => entry.id)).toEqual(["q2"]);
    expect(updated.blocks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ role: "user", text: "first queued" }),
      ]),
    );
    expect(mounted.flushHarnessEvents).toHaveBeenCalled();
  });

  it("keeps the row and clears turnReady when the provider defers the steer", async () => {
    const steerTurn = vi.fn(async () => {
      throw new TurnNotReadyError("turn not ready");
    });
    registerHarness(adapter({ steerTurn }));
    const first = queuedMessage({ id: "q1", text: "first queued" });
    const mounted = makeDeps([monoSession({ queuedMessages: [first] })]);
    const submit = mountSubmit(root, mounted.deps);

    await expect(
      submit.send(SESSION_ID, first.text, [], {
        projectLocationReady: true,
        queuedMessageId: first.id,
        followUpBehavior: "steer",
      }),
    ).resolves.toBe(false);

    const updated = mounted.sessionsRef.current[0]!;
    expect(updated.turnReady).toBe(false);
    expect(updated.queuedMessages?.[0]).toMatchObject({ id: "q1" });
    expect(updated.queuedMessages?.[0]?.error).toBeUndefined();
  });

  it("marks the row failed and pauses the queue when delivery fails", async () => {
    const steerTurn = vi.fn(async () => {
      throw new Error("provider lost");
    });
    registerHarness(adapter({ steerTurn }));
    const first = queuedMessage({ id: "q1", text: "first queued" });
    const mounted = makeDeps([monoSession({ queuedMessages: [first] })]);
    const submit = mountSubmit(root, mounted.deps);

    await expect(
      submit.send(SESSION_ID, first.text, [], {
        projectLocationReady: true,
        queuedMessageId: first.id,
        followUpBehavior: "steer",
      }),
    ).resolves.toBe(false);

    const updated = mounted.sessionsRef.current[0]!;
    expect(updated.queueStatus).toBe("paused");
    expect(updated.queuedMessages?.[0]).toMatchObject({
      id: "q1",
      error: "provider lost",
    });
  });
});
