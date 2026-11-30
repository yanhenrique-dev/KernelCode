// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import { SECOND_OPINION_TITLE } from "../../features/sessions/model/secondOpinion";
import {
  registerHarness,
  resetHarnessRegistryForTests,
} from "../../integrations/harness/core/registry";
import {
  adapter,
  block,
  session,
  SESSION_ID,
} from "../../test/fixtures/sessionSubmission";
import type { SubmitOptions } from "../model/submission";
import { buildOptimisticTurn } from "./submission/optimistic";
import { buildSubmissionPlan, classifySubmission } from "./submission/plan";
import type { SubmissionCandidate } from "./submission/types";

function candidate(
  current: SubmissionCandidate["current"],
  overrides: Partial<SubmissionCandidate> = {},
): SubmissionCandidate {
  return {
    current,
    draftBlock: undefined,
    editedResend: undefined,
    editedProviderTurnId: undefined,
    intent: "default",
    approvedPlan: undefined,
    noteCard: undefined,
    handoffCard: undefined,
    ...overrides,
  };
}

function planFor(current: SubmissionCandidate["current"], options?: SubmitOptions) {
  const classification = classifySubmission({
    session: current,
    text: "hello",
    options,
    noteCard: undefined,
  });
  return {
    classification,
    plan: buildSubmissionPlan({
      candidate: candidate(current, {
        intent: classification.intent,
        noteCard: options?.noteCard,
        handoffCard: options?.handoffCard,
      }),
      classification,
      options,
      attachments: [],
    }),
  };
}

beforeEach(() => {
  localStorage.clear();
  resetHarnessRegistryForTests();
  registerHarness(adapter());
});

describe("submission plan characterization", () => {
  it("turns /operator into app access without keeping the command in the prompt", () => {
    const classification = classifySubmission({
      session: session(),
      text: "/operator inspect the project",
      options: undefined,
      noteCard: undefined,
    });

    expect(classification.operatorCommand).toEqual({
      text: "inspect the project",
      matched: true,
    });
    expect(classification.promptText).toBe("inspect the project");
    expect(classification.harnessText).toBe("inspect the project");
    expect(classification.operatorAccess).toBe(true);
    expect(classification.rawCommand).toBe(false);
  });

  it("sends the CI repair prompt verbatim and keeps it as turn metadata", () => {
    const options = {
      ciRepair: { prompt: "repair the failing checks" },
    } as SubmitOptions;
    const classification = classifySubmission({
      session: session(),
      text: "the user's note",
      options,
      noteCard: undefined,
    });

    expect(classification.ciContext).toBe("repair the failing checks");
    expect(classification.harnessText).toBe("repair the failing checks");
    expect(classification.submittedText).toBe("the user's note");
  });

  it("seeds the first title from the prompt and marks app-authored turns", () => {
    const current = session({ blocks: [] });
    const classification = classifySubmission({
      session: current,
      text: "hello",
      options: { managed: true, appRequestId: "req-1" },
      noteCard: undefined,
    });
    const plan = buildSubmissionPlan({
      candidate: candidate(current),
      classification,
      options: { managed: true, appRequestId: "req-1" },
      attachments: [],
    });

    expect(plan.isFirstTurn).toBe(true);
    expect(plan.placeholderTitle).toBe(true);
    expect(plan.titleSeed).toContain("hello");
    expect(plan.cards).toMatchObject({
      appRequestId: "req-1",
      internal: true,
    });
    expect(plan.queuedHandoff).toBeNull();
  });

  it("keeps a custom title and marks plan turns", () => {
    const current = session({
      title: "My chat",
      blocks: [block({ id: "u1", text: "earlier" })],
    });
    const { plan } = planFor(current, { intent: "plan" });

    expect(plan.isFirstTurn).toBe(false);
    expect(plan.titleSeed).toBe("My chat");
    expect(plan.cards.intent).toBe("plan");
  });

  it("uses the second-opinion visible title and carries the card", () => {
    const options: SubmitOptions = {
      secondOpinion: { from: "opencode", to: "opencode" },
    };
    const { plan } = planFor(session({ blocks: [] }), options);

    expect(plan.visibleText).toBe(SECOND_OPINION_TITLE);
    expect(plan.cards.secondOpinion).toEqual(options.secondOpinion);
  });

  it("keeps the user's text visible for a handoff card", () => {
    const options: SubmitOptions = {
      handoffCard: {
        from: "opencode",
        to: "opencode",
        brief: "carry this context",
      },
    };
    const { plan } = planFor(session({ blocks: [] }), options);

    expect(plan.visibleText).toBe("hello");
    expect(plan.cards.secondOpinion).toMatchObject({ kind: "handoff" });
    expect(plan.queuedHandoff).toBeNull();
  });

  it("maps the plan into the optimistic turn without changing its defaults", () => {
    const current = session({ blocks: [] });
    const options: SubmitOptions = { queuedMessageId: "q1" };
    const { classification, plan } = planFor(current, options);
    const turn = buildOptimisticTurn({
      sessionId: SESSION_ID,
      candidate: candidate(current, { intent: classification.intent }),
      plan,
      options,
    });

    expect(turn).toMatchObject({
      sessionId: SESSION_ID,
      titleSeed: plan.titleSeed,
      isFirstTurn: true,
      queuedMessageId: "q1",
      live: true,
      cards: plan.cards,
      pendingSwitch: null,
    });
  });
});
