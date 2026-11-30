import { describe, expect, it, vi } from "vitest";
import type { HarnessEvent } from "../../integrations/harness";
import type { EditedResendAttempt } from "../../features/sessions/model/editLastTurn";
import type { Session } from "../../features/sessions/model/session";
import { createTurnEventRouter } from "./submission/events";
import type { TurnEventState } from "./submission/events";

function state(overrides: Partial<TurnEventState> = {}): TurnEventState {
  return {
    controlText: "",
    controlOutcome: { status: "failed", text: "" },
    proposalText: "",
    nativeProposalText: "",
    nativePlanSeen: false,
    providerFailureSeen: false,
    ...overrides,
  };
}

function editedResend(accepted = false): EditedResendAttempt {
  let isAccepted = accepted;
  return {
    blocks: [],
    markProviderRewound: vi.fn(),
    markAccepted: vi.fn(() => {
      isAccepted = true;
    }),
    isAccepted: vi.fn(() => isAccepted),
    replace: vi.fn((session: Session) => session),
    recoverAfterFailure: vi.fn((session: Session) => session),
    reject: vi.fn(),
  };
}

function routerInput(overrides: {
  state?: TurnEventState;
  editedResend?: EditedResendAttempt;
  intent?: "default" | "plan" | "build" | "orchestrate";
  proposalDraft?: boolean;
  wrapText?: string | null;
} = {}) {
  const turnGen = { current: new Map([["s1", 1]]) };
  const enqueueHarnessEvent = vi.fn();
  const nudgeOpenEditors = vi.fn();
  const trackSessionEdits = vi.fn();
  const revealHandoff = vi.fn();
  const commitSubmittedTurn = vi.fn();
  const setSessions = vi.fn();
  const eventState = overrides.state ?? state();
  const router = createTurnEventRouter({
    sessionId: "s1",
    gen: 1,
    turnGen,
    state: eventState,
    proposalDraft: overrides.proposalDraft
      ? ({
          version: 1,
          leadId: "s1",
          cwd: "/project",
          checkoutCwd: "/project",
          request: "do it",
          author: { harness: "opencode", model: "m", name: "M" },
          settings: { choices: [], maxWorkers: 2 },
          status: "planning",
          title: "Plan",
          summary: "",
          tasks: [],
        } as never)
      : undefined,
    intent: overrides.intent ?? "default",
    planEventKey: "turn:1:key",
    editedResend: overrides.editedResend,
    wrapText: overrides.wrapText ?? null,
    workCwd: "/project",
    onSettled: undefined,
    enqueueHarnessEvent,
    revealHandoff,
    nudgeOpenEditors,
    trackSessionEdits,
    commitSubmittedTurn,
    sessionsRef: { current: [{ id: "s1" } as Session] },
    setSessions,
  });
  return {
    router,
    state: eventState,
    turnGen,
    enqueueHarnessEvent,
    nudgeOpenEditors,
    trackSessionEdits,
    revealHandoff,
    commitSubmittedTurn,
  };
}

describe("turn event routing characterization", () => {
  it("buffers an edited resend until acceptance, then replays in order", () => {
    const resend = editedResend();
    const mounted = routerInput({ editedResend: resend });
    const delta: HarnessEvent = { type: "message.delta", text: "a" };
    const completed: HarnessEvent = { type: "message.completed" };

    mounted.router.routeTurnEvent(delta);
    mounted.router.routeTurnEvent(completed);
    expect(mounted.enqueueHarnessEvent).not.toHaveBeenCalled();

    mounted.router.acceptEditedResend();

    expect(mounted.commitSubmittedTurn).toHaveBeenCalledTimes(1);
    expect(resend.markAccepted).toHaveBeenCalledTimes(1);
    expect(mounted.enqueueHarnessEvent.mock.calls).toEqual([
      ["s1", delta],
      ["s1", completed],
    ]);
  });

  it("gives a plan reply one stable turn key and records it", () => {
    const mounted = routerInput({ intent: "plan" });
    const event: HarnessEvent = { type: "plan", text: "# Plan", key: "raw" };

    mounted.router.routeTurnEvent(event);

    expect(mounted.state.nativePlanSeen).toBe(true);
    expect(mounted.enqueueHarnessEvent).toHaveBeenCalledWith("s1", {
      ...event,
      key: "turn:1:key",
    });
  });

  it("holds proposal text back and flags a provider failure", () => {
    const mounted = routerInput({ proposalDraft: true });
    mounted.router.routeTurnEvent({ type: "message.delta", text: "one" });
    mounted.router.routeTurnEvent({ type: "message.delta", text: " two" });
    mounted.router.routeTurnEvent({ type: "message.completed" });
    mounted.router.routeTurnEvent({ type: "plan", text: "native" });
    mounted.router.routeTurnEvent({ type: "session.error", message: "boom" });

    expect(mounted.state.proposalText).toBe("one two\n");
    expect(mounted.state.nativeProposalText).toBe("native");
    expect(mounted.state.providerFailureSeen).toBe(true);
    expect(mounted.state.controlOutcome.error).toBe("boom");
    expect(mounted.enqueueHarnessEvent).toHaveBeenCalledWith("s1", {
      type: "session.error",
      message: "boom",
    });
    expect(mounted.enqueueHarnessEvent).toHaveBeenCalledTimes(1);
  });

  it("reveals a pending handoff when the provider starts", () => {
    const mounted = routerInput({ wrapText: "recap" });

    mounted.router.routeTurnEvent({ type: "session.started" });
    mounted.router.routeTurnEvent({ type: "message.delta", text: "hi" });

    expect(mounted.revealHandoff).toHaveBeenCalledTimes(1);
    expect(mounted.revealHandoff).toHaveBeenCalledWith("recap");
    expect(mounted.nudgeOpenEditors).toHaveBeenCalledTimes(2);
    expect(mounted.trackSessionEdits).toHaveBeenCalledTimes(2);
  });

  it("ignores an event from a superseded turn", () => {
    const mounted = routerInput();
    mounted.turnGen.current.set("s1", 2);

    mounted.router.routeTurnEvent({ type: "message.delta", text: "late" });

    expect(mounted.enqueueHarnessEvent).not.toHaveBeenCalled();
    expect(mounted.nudgeOpenEditors).not.toHaveBeenCalled();
  });
});
