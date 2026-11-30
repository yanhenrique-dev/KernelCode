// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SendTurnInput } from "../../integrations/harness/core/types";
import type { Block } from "../../features/sessions/model/session";
import {
  registerHarness,
  resetHarnessRegistryForTests,
} from "../../integrations/harness/core/registry";
import { saveLocale } from "../../shared/lib/locale";
import {
  adapter,
  block,
  deferred,
  flushPromises,
  makeDeps,
  mountSubmit,
  session,
  SESSION_ID,
} from "../../test/fixtures/sessionSubmission";
import { buildPlanPrompt } from "../../features/sessions/model/plan";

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

describe("useSessionSubmit managed gate characterization", () => {
  it("settles pendingSwitch, preparing handoff and removal as unavailable", async () => {
    const sendTurn = vi.fn(async () => undefined);
    registerHarness(adapter({ sendTurn }));
    const cases = [
      {
        label: "pending provider switch",
        setup: (mounted: ReturnType<typeof makeDeps>) => {
          mounted.sessionsRef.current = [
            session({
              pendingSwitch: {
                from: "opencode",
                fromModel: mounted.sessionsRef.current[0]!.model,
                fromSettings: {},
              },
            }),
          ];
        },
      },
      {
        label: "preparing handoff",
        setup: (mounted: ReturnType<typeof makeDeps>) => {
          mounted.sessionsRef.current = [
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
          ];
        },
      },
      {
        label: "removing session",
        setup: (mounted: ReturnType<typeof makeDeps>) => {
          mounted.deps.refs.removingSessionIds.current.add(SESSION_ID);
        },
      },
    ];

    for (const entry of cases) {
      const mounted = makeDeps();
      entry.setup(mounted);
      const before = mounted.sessionsRef.current;
      const onSettled = vi.fn();
      const submit = mountSubmit(root, mounted.deps);

      await expect(
        submit.send(SESSION_ID, "hello", [], {
          managed: true,
          onSettled,
        }),
      ).resolves.toBe(false);
      expect(onSettled, entry.label).toHaveBeenCalledTimes(1);
      expect(onSettled, entry.label).toHaveBeenCalledWith(
        expect.objectContaining({ status: "failed", text: "" }),
      );
      expect(mounted.sessionsRef.current, entry.label).toBe(before);
      await flushPromises();
    }
    expect(sendTurn).not.toHaveBeenCalled();
  });
});

describe("useSessionSubmit optimistic commit characterization", () => {
  it("shows the local user turn and busy state before sendTurn resolves", async () => {
    const turn = deferred<void>();
    let sent: SendTurnInput | undefined;
    const sendTurn = vi.fn(async (input: SendTurnInput) => {
      sent = input;
      await turn.promise;
    });
    registerHarness(adapter({ sendTurn }));
    const mounted = makeDeps();
    const onSettled = vi.fn();
    const submit = mountSubmit(root, mounted.deps);

    await expect(
      submit.send(SESSION_ID, "hello", [], {
        projectLocationReady: true,
        onSettled,
      }),
    ).resolves.toBe(true);

    const optimistic = mounted.sessionsRef.current[0]!;
    expect(optimistic.busy).toBe(true);
    expect(optimistic.blocks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ role: "user", text: "hello" }),
      ]),
    );
    expect(mounted.sets[0]?.[0]?.blocks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ role: "user", text: "hello" }),
      ]),
    );

    await waitFor(() => expect(sendTurn).toHaveBeenCalledTimes(1));
    expect(sent).toMatchObject({
      sessionId: SESSION_ID,
      cwd: "/project",
      text: "hello",
      attachments: [],
      skillIds: [],
    });
    expect(onSettled).not.toHaveBeenCalled();

    turn.resolve(undefined);
    await waitFor(() => expect(onSettled).toHaveBeenCalledTimes(1));
    expect(onSettled).toHaveBeenCalledWith(
      expect.objectContaining({ status: "completed" }),
    );
    expect(mounted.sessionsRef.current[0]?.busy).toBe(false);
    expect(mounted.sets.at(-1)?.[0]?.busy).toBe(false);
  });

  it("forwards the accepted turn event to the harness event queue", async () => {
    let accepted = false;
    const sendTurn = vi.fn((input: SendTurnInput) => {
      input.onAccepted?.();
      accepted = true;
      return Promise.resolve();
    });
    registerHarness(adapter({ sendTurn }));
    const mounted = makeDeps();
    const onSettled = vi.fn();
    const submit = mountSubmit(root, mounted.deps);

    await submit.send(SESSION_ID, "hello", [], {
      projectLocationReady: true,
      onSettled,
    });
    await waitFor(() => expect(onSettled).toHaveBeenCalledTimes(1));

    expect(accepted).toBe(true);
    expect(mounted.enqueueHarnessEvent).toHaveBeenCalledWith(SESSION_ID, {
      type: "turn.ready",
    });
  });
});

describe("useSessionSubmit draft and build characterization", () => {
  it("removes the draft, marks the approved plan building and sends the plan prompt", async () => {
    const turn = deferred<void>();
    const sent = deferred<SendTurnInput>();
    const sendTurn = vi.fn(async (input: SendTurnInput) => {
      sent.resolve(input);
      await turn.promise;
    });
    registerHarness(adapter({ sendTurn }));
    const planText = "# Plan\n\n- Extract the queue\n- Add tests";
    const mounted = makeDeps([
      session({
        blocks: [
          block({ id: "draft-1", text: "saved draft", draft: true }),
          block({
            id: "plan-1",
            role: "plan",
            text: planText,
            plan: { status: "ready" },
          }),
        ],
      }),
    ]);
    const onSettled = vi.fn();
    const submit = mountSubmit(root, mounted.deps);
    const target = mounted.sessionsRef.current[0]!;

    await expect(
      submit.send(SESSION_ID, "build the plan", [], {
        projectLocationReady: true,
        intent: "build",
        draftBlockId: "draft-1",
        planBlockId: "plan-1",
        buildTarget: {
          harness: target.harness,
          model: target.model,
          modelSettings: target.modelSettings,
        },
        onSettled,
      }),
    ).resolves.toBe(true);

    const committed = mounted.sessionsRef.current[0]!;
    expect(committed.blocks.some((entry) => entry.id === "draft-1")).toBe(false);
    expect(committed.blocks.find((entry) => entry.id === "plan-1")?.plan).toMatchObject(
      { status: "building", approvedText: planText },
    );

    const input = await sent.promise;
    expect(input).toMatchObject({
      sessionId: SESSION_ID,
      intent: "build",
      text: buildPlanPrompt(planText),
    });

    turn.resolve(undefined);
    await waitFor(() => expect(onSettled).toHaveBeenCalledTimes(1));
    expect(
      mounted.sessionsRef.current[0]?.blocks.find(
        (entry) => entry.id === "plan-1",
      )?.plan,
    ).toMatchObject({ status: "built" });
  });
});

describe("useSessionSubmit offline characterization", () => {
  it("appends the user turn plus an error notice and settles failed", async () => {
    const sendTurn = vi.fn(async () => undefined);
    registerHarness(adapter({ live: false, sendTurn }));
    const mounted = makeDeps();
    const onSettled = vi.fn();
    const submit = mountSubmit(root, mounted.deps);

    await expect(
      submit.send(SESSION_ID, "hello", [], {
        projectLocationReady: true,
        onSettled,
      }),
    ).resolves.toBe(true);

    await waitFor(() => expect(onSettled).toHaveBeenCalledTimes(1));
    expect(onSettled).toHaveBeenCalledWith(
      expect.objectContaining({ status: "failed", text: "" }),
    );
    expect(sendTurn).not.toHaveBeenCalled();
    const updated = mounted.sessionsRef.current[0]!;
    expect(updated.busy).toBe(false);
    expect(updated.blocks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ role: "user", text: "hello" }),
        expect.objectContaining({ role: "system", notice: "error" }),
      ]),
    );
  });
});

describe("useSessionSubmit edited resend characterization", () => {
  function editableSession() {
    return session({
      blocks: [
        block({
          id: "u1",
          text: "original prompt",
          providerTurnId: "turn-1",
        }),
        block({ id: "a1", role: "assistant", text: "previous answer" }),
      ],
    });
  }

  it("buffers events until acceptance and commits synchronously on accept", async () => {
    const rewindLastTurn = vi.fn(async () => ({ submitted: false }));
    let eventsBeforeAccept = -1;
    let blocksAfterAccept: Block[] = [];
    const mounted = makeDeps([editableSession()]);
    const sendTurn = vi.fn((input: SendTurnInput) => {
      input.onEvent({ type: "message.delta", text: "buffered delta" });
      eventsBeforeAccept = mounted.enqueueHarnessEvent.mock.calls.length;
      input.onAccepted?.();
      blocksAfterAccept = mounted.sessionsRef.current[0]!.blocks;
      return Promise.resolve();
    });
    registerHarness(adapter({ rewindLastTurn, sendTurn }));
    const onSettled = vi.fn();
    const onResendRejected = vi.fn();
    const submit = mountSubmit(root, mounted.deps);

    await submit.send(SESSION_ID, "edited prompt", [], {
      projectLocationReady: true,
      resendEdited: true,
      onSettled,
      onResendRejected,
    });
    await waitFor(() => expect(onSettled).toHaveBeenCalledTimes(1));

    expect(eventsBeforeAccept).toBe(0);
    expect(blocksAfterAccept).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ role: "user", text: "edited prompt" }),
      ]),
    );
    expect(
      blocksAfterAccept.some(
        (entry) => entry.role === "user" && entry.text === "original prompt",
      ),
    ).toBe(false);
    expect(rewindLastTurn).toHaveBeenCalledWith(
      expect.objectContaining({
        sessionId: SESSION_ID,
        providerTurnId: "turn-1",
      }),
    );
    expect(mounted.enqueueHarnessEvent).toHaveBeenCalledWith(SESSION_ID, {
      type: "message.delta",
      text: "buffered delta",
    });
    expect(onResendRejected).not.toHaveBeenCalled();
    expect(onSettled).toHaveBeenCalledWith(
      expect.objectContaining({ status: "completed" }),
    );
  });

  it("recovers the provider-rewound prompt when the replacement send fails", async () => {
    const rewindLastTurn = vi.fn(async () => ({ submitted: false }));
    const sendTurn = vi.fn(async () => {
      throw new Error("replacement failed");
    });
    const stopSession = vi.fn(async () => undefined);
    registerHarness(adapter({ rewindLastTurn, sendTurn, stopSession }));
    const mounted = makeDeps([editableSession()]);
    const onSettled = vi.fn();
    const onResendRejected = vi.fn();
    const submit = mountSubmit(root, mounted.deps);

    await submit.send(SESSION_ID, "edited prompt", [], {
      projectLocationReady: true,
      resendEdited: true,
      onSettled,
      onResendRejected,
    });
    await waitFor(() => expect(onSettled).toHaveBeenCalledTimes(1));

    expect(onResendRejected).toHaveBeenCalledWith({ providerRewound: true });
    expect(stopSession).toHaveBeenCalledWith(SESSION_ID);
    expect(onSettled).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "failed",
        error: "replacement failed",
      }),
    );
    const updated = mounted.sessionsRef.current[0]!;
    expect(updated.busy).toBe(false);
    expect(
      updated.blocks.some(
        (entry) => entry.role === "user" && entry.text === "original prompt",
      ),
    ).toBe(false);
  });
});
