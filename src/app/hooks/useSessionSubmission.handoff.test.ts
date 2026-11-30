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
  makeDeps,
  mountSubmit,
  session,
  SESSION_ID,
} from "../../test/fixtures/sessionSubmission";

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

describe("useSessionSubmit handoff characterization", () => {
  it("carries a pending handoff brief plus earlier messages, then consumes it", async () => {
    let sent: SendTurnInput | undefined;
    const sendTurn = vi.fn(async (input: SendTurnInput) => {
      sent = input;
      input.onEvent({ type: "session.started" });
      input.onEvent({ type: "message.delta", text: "continued answer" });
      input.onEvent({ type: "message.completed" });
    });
    registerHarness(adapter({ sendTurn }));
    const mounted = makeDeps([
      session({
        blocks: [
          block({
            id: "handoff-1",
            role: "handoff",
            text: "recap from the previous provider",
            handoff: {
              from: "opencode",
              to: "opencode",
              status: "ready",
              pending: true,
            },
          }),
          block({ id: "u1", text: "an earlier follow-up" }),
        ],
      }),
    ]);
    const onSettled = vi.fn();
    const submit = mountSubmit(root, mounted.deps);

    await submit.send(SESSION_ID, "continue here", [], {
      projectLocationReady: true,
      onSettled,
    });
    await waitFor(() => expect(onSettled).toHaveBeenCalledTimes(1));

    expect(sent?.text).toContain("recap from the previous provider");
    expect(sent?.text).toContain("an earlier follow-up");
    expect(sent?.text).toContain("continue here");
    const handoff = mounted.sessionsRef.current[0]?.blocks.find(
      (entry) => entry.id === "handoff-1",
    );
    expect(handoff?.handoff).toMatchObject({
      status: "ready",
      pending: false,
    });
    expect(onSettled).toHaveBeenCalledWith(
      expect.objectContaining({ status: "completed" }),
    );
  });

  it("wraps a composer handoff card even without a handoff block", async () => {
    let sent: SendTurnInput | undefined;
    const sendTurn = vi.fn(async (input: SendTurnInput) => {
      sent = input;
      input.onEvent({ type: "session.started" });
    });
    registerHarness(adapter({ sendTurn }));
    const mounted = makeDeps([session({ blocks: [] })]);
    const onSettled = vi.fn();
    const submit = mountSubmit(root, mounted.deps);

    await submit.send(SESSION_ID, "continue here", [], {
      projectLocationReady: true,
      handoffCard: {
        from: "opencode",
        to: "opencode",
        brief: "card brief for the new provider",
      },
      onSettled,
    });
    await waitFor(() => expect(onSettled).toHaveBeenCalledTimes(1));

    expect(sent?.text).toContain("card brief for the new provider");
    expect(sent?.text).toContain("continue here");
    expect(mounted.sessionsRef.current[0]?.handoffCard).toBeUndefined();
    expect(onSettled).toHaveBeenCalledWith(
      expect.objectContaining({ status: "completed" }),
    );
  });
});
