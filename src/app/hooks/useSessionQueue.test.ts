// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  newSession,
  type QueuedMessage,
  type Session,
} from "../../features/sessions/model/session";
import {
  registerHarness,
  resetHarnessRegistryForTests,
} from "../../integrations/harness/core/registry";
import { useSessionQueue, type SessionQueueDeps } from "./useSessionQueue";

vi.mock("../../shared/lib/locale", () => ({
  useLocale: () => ({ t: (key: string) => key }),
  t: (localeOrKey: string, key?: string) => key ?? localeOrKey,
  loadLocale: () => "en",
}));

function message(overrides: Partial<QueuedMessage> = {}): QueuedMessage {
  return {
    id: "m1",
    text: "queued text",
    attachments: [],
    intent: "default",
    ...overrides,
  } as QueuedMessage;
}

function session(overrides: Partial<Session> = {}): Session {
  return {
    ...newSession("opencode", "/project"),
    id: "s1",
    ...overrides,
  } as Session;
}

type Flows = SessionQueueDeps["flows"];

function mount(initial: Session[], flows: Partial<Flows> = {}) {
  let hook: ReturnType<typeof useSessionQueue> | undefined;
  const sessionsRef: { current: Session[] } = { current: initial };
  const history: Session[][] = [];
  let deps: SessionQueueDeps;

  const setSessions = vi.fn(
    (updater: Session[] | ((current: Session[]) => Session[])) => {
      sessionsRef.current =
        typeof updater === "function" ? updater(sessionsRef.current) : updater;
      history.push(sessionsRef.current);
      render();
    },
  );

  function Probe() {
    hook = useSessionQueue(deps);
    return null;
  }

  const render = () => {
    deps = {
      state: { sessions: sessionsRef.current, sessionsRef, setSessions },
      flows: {
        submitSession: vi.fn(() => true),
        submit: vi.fn(() => true),
        enqueueHarnessEvent: vi.fn(),
        flushHarnessEvents: vi.fn(),
        ...flows,
      },
    };
    act(() => root.render(createElement(Probe)));
  };

  render();

  return {
    get hook() {
      if (!hook) throw new Error("hook did not render");
      return hook;
    },
    get deps() {
      return deps;
    },
    sessionsRef,
    history,
    setSessions,
  };
}

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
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

describe("useSessionQueue dispatch", () => {
  it("sends the idle head once and forwards its options", async () => {
    const submitSession = vi.fn(async () => true);
    const mounted = mount(
      [session({ queuedMessages: [message()] })],
      { submitSession },
    );
    // Acceptance removes the message in the real flow; mirror it so the
    // sweep does not fire again.
    submitSession.mockImplementation(async () => {
      mounted.setSessions((current) =>
        current.map((entry) =>
          entry.id === "s1" ? { ...entry, queuedMessages: undefined } : entry,
        ),
      );
      return true;
    });

    await vi.waitFor(() => expect(submitSession).toHaveBeenCalledTimes(1));
    expect(submitSession).toHaveBeenCalledWith("s1", "queued text", [], {
      queuedMessageId: "m1",
      followUpBehavior: undefined,
      noteCard: undefined,
      handoffCard: undefined,
      intent: "default",
    });
  });

  it("pauses the queue with the reason when delivery throws", async () => {
    const submitSession = vi.fn(async () => {
      throw new Error("provider down");
    });
    const mounted = mount(
      [session({ queuedMessages: [message()] })],
      { submitSession },
    );

    await vi.waitFor(() =>
      expect(mounted.sessionsRef.current[0].queueStatus).toBe("paused"),
    );
    expect(mounted.sessionsRef.current[0].queuedMessages?.[0].error).toBe(
      "provider down",
    );
  });

  it("pauses an active queue when a non-Mono dispatch is rejected", async () => {
    const submitSession = vi.fn(async () => false);
    const mounted = mount(
      [
        session({
          queueStatus: "active",
          queuedMessages: [message()],
        }),
      ],
      { submitSession },
    );

    await vi.waitFor(() => expect(submitSession).toHaveBeenCalledTimes(1));
    await vi.waitFor(() =>
      expect(mounted.sessionsRef.current[0].queueStatus).toBe("paused"),
    );
    expect(mounted.sessionsRef.current[0].queuedMessages?.[0]).toMatchObject({
      id: "m1",
      error: "app.gate.delivery.unavailable",
    });
    expect(submitSession).toHaveBeenCalledTimes(1);
  });

  it("keeps a paused queue idle", async () => {
    const submitSession = vi.fn(() => true);
    mount(
      [
        session({
          queueStatus: "paused",
          queuedMessages: [message()],
        }),
      ],
      { submitSession },
    );

    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(submitSession).not.toHaveBeenCalled();
  });
});

describe("useSessionQueue handlers", () => {
  it("deletes a queued message and clears the empty queue", () => {
    const mounted = mount([session({ queuedMessages: [message()] })]);

    act(() => mounted.hook.onDeleteQueuedMessage("s1", "m1"));

    expect(mounted.sessionsRef.current[0].queuedMessages).toBeUndefined();
  });

  it("marks which message is being edited", () => {
    const mounted = mount([session({ queuedMessages: [message()] })]);

    act(() => mounted.hook.onQueuedMessageEditingChange("s1", "m1"));
    expect(mounted.sessionsRef.current[0].editingQueuedMessageId).toBe("m1");

    act(() => mounted.hook.onQueuedMessageEditingChange("s1", undefined));
    expect(mounted.sessionsRef.current[0].editingQueuedMessageId).toBeUndefined();
  });

  it("saves an edited message and clears its error", () => {
    const mounted = mount([
      session({ queuedMessages: [message({ error: "failed" })] }),
    ]);

    act(() => mounted.hook.onEditQueuedMessage("s1", "m1", "edited"));

    const queued = mounted.sessionsRef.current[0].queuedMessages?.[0];
    expect(queued?.text).toBe("edited");
    expect(queued?.error).toBeUndefined();
    expect(mounted.sessionsRef.current[0].editingQueuedMessageId).toBeUndefined();
  });

  it("steers a queued message through the submit port", () => {
    registerHarness({ id: "opencode", live: true } as never);
    const submit = vi.fn(() => true);
    const mounted = mount(
      [session({ busy: true, turnReady: true, queuedMessages: [message()] })],
      { submit },
    );

    act(() => mounted.hook.onSteerQueuedMessage("s1", "m1"));

    expect(submit).toHaveBeenCalledWith(
      "s1",
      "queued text",
      [],
      expect.objectContaining({ followUpBehavior: "steer", queuedMessageId: "m1" }),
    );
  });

  it("resumes a paused queue with the continue prompt", () => {
    const submit = vi.fn(() => true);
    const mounted = mount(
      [
        session({
          queueStatus: "paused",
          queuedMessages: [message()],
        }),
      ],
      { submit },
    );

    act(() => mounted.hook.onResumeQueue("s1"));

    expect(
      mounted.history.some((state) => state[0].queueStatus === "resuming"),
    ).toBe(true);
    expect(submit).toHaveBeenCalledWith("s1", expect.any(String), [], {
      followUpBehavior: "steer",
    });
  });

  it("ignores a resume when the queue is not paused", () => {
    const submit = vi.fn(() => true);
    const mounted = mount(
      [session({ queuedMessages: [message()] })],
      { submit },
    );

    act(() => mounted.hook.onResumeQueue("s1"));

    expect(submit).not.toHaveBeenCalled();
  });
});
