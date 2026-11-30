import { afterEach, describe, expect, it } from "vitest";
import { newSession, type Block, type Session } from "../../features/sessions/model/session";
import { setWorktreeFocus } from "../../features/source-control/model/worktreeFocus";
import {
  currentWorkspace,
  lastAssistantTextInTurn,
  turnNeedsNoResponseNotice,
  userTurnCards,
  withHarnessChoice,
  withPlanBuildTarget,
  withPlanStatus,
} from "./submissionFacts";

function session(overrides: Partial<Session> = {}): Session {
  return { ...newSession("opencode", "/project"), id: "s1", ...overrides };
}

function block(overrides: Partial<Block> & { id: string }): Block {
  return { role: "assistant", text: "", ...overrides };
}

afterEach(() => {
  setWorktreeFocus("/project", undefined);
});

describe("withPlanStatus", () => {
  it("updates only the matching plan block", () => {
    const plan = block({ id: "p1", role: "plan", text: "plan" });
    const other = block({ id: "a1", role: "assistant", text: "hi" });

    const next = withPlanStatus(session({ blocks: [plan, other] }), "p1", "built");

    expect(next.blocks[0].plan?.status).toBe("built");
    expect(next.blocks[1]).toBe(other);
  });

  it("keeps the block untouched when the id is a different role", () => {
    const user = block({ id: "u1", role: "user", text: "hello" });

    const next = withPlanStatus(session({ blocks: [user] }), "u1", "built");

    expect(next.blocks[0].plan).toBeUndefined();
  });
});

describe("lastAssistantTextInTurn", () => {
  it("returns the newest assistant text of the open turn", () => {
    const value = session({
      blocks: [
        block({ id: "u1", role: "user", text: "first" }),
        block({ id: "a1", text: "old answer" }),
        block({ id: "u2", role: "user", text: "second" }),
        block({ id: "a2", text: "new answer" }),
      ],
    });

    expect(lastAssistantTextInTurn(value)).toBe("new answer");
  });

  it("stops at the previous user turn", () => {
    const value = session({
      blocks: [
        block({ id: "u1", role: "user", text: "first" }),
        block({ id: "a1", text: "old answer" }),
        block({ id: "u2", role: "user", text: "second" }),
        block({ id: "r1", role: "reasoning", text: "thinking" }),
      ],
    });

    expect(lastAssistantTextInTurn(value)).toBe("");
  });

  it("ignores assistant blocks that belong to a queued message", () => {
    const value = session({
      blocks: [
        block({ id: "u1", role: "user", text: "first" }),
        block({ id: "a1", text: "answered" }),
        block({ id: "q1", text: "queued reply" }),
      ],
      queuedMessages: [
        {
          id: "m1",
          blockId: "q1",
          text: "pending",
          attachments: [],
          intent: "default",
        },
      ],
    });

    expect(lastAssistantTextInTurn(value)).toBe("answered");
  });
});

describe("userTurnCards", () => {
  it("is undefined when the turn carries no card", () => {
    expect(userTurnCards(undefined)).toBeUndefined();
  });

  it("keeps the display fields of the note card", () => {
    const cards = userTurnCards({
      id: "n1",
      slug: "note",
      title: "Note",
      body: "body",
      sourceCwd: "/project",
    });

    expect(cards).toEqual({
      noteCard: {
        id: "n1",
        slug: "note",
        title: "Note",
        sourceCwd: "/project",
      },
    });
  });
});

describe("withHarnessChoice", () => {
  it("drops the context window when the model changes", () => {
    const value = session({
      model: "model-a",
      context: { used: 10, window: 1000 },
    });

    const next = withHarnessChoice(value, "opencode", "model-b", {});

    expect(next.model).toBe("model-b");
    expect(next.context).toEqual({ used: 10 });
  });

  it("keeps the provider identity when the harness stays the same", () => {
    const value = session({
      providerSessionId: "provider-1",
      providerAccountId: "account-1",
    });

    const next = withHarnessChoice(value, "opencode", value.model, {});

    expect(next.providerSessionId).toBe("provider-1");
    expect(next.providerAccountId).toBe("account-1");
  });
});

describe("withPlanBuildTarget", () => {
  it("applies the target model and settings", () => {
    const value = session();

    const next = withPlanBuildTarget(value, {
      harness: "opencode",
      model: nextModel(),
      modelSettings: {},
    });

    expect(next.harness).toBe("opencode");
    expect(next.model).toBe(nextModel());
  });
});

describe("currentWorkspace", () => {
  it("falls back to the project when no worktree has focus", () => {
    expect(currentWorkspace("/project")).toBe("/project");
  });

  it("uses the focused worktree", () => {
    setWorktreeFocus("/project", { path: "/project/wt", branch: "feat" });

    expect(currentWorkspace("/project")).toBe("/project/wt");
  });
});

/** A model id the catalog knows, so resolution keeps it. */
function nextModel(): string {
  return newSession("opencode", "/project").model;
}

describe("turnNeedsNoResponseNotice", () => {
  it("reports a turn that ended with tools but no text", () => {
    const s = session({
      blocks: [
        block({ id: "u1", role: "user", text: "run it" }),
        block({ id: "t1", role: "tool", text: "Ran the tests" }),
      ],
    });

    expect(turnNeedsNoResponseNotice(s, false)).toBe(true);
  });

  it("stays quiet when the turn answered or the user stopped it", () => {
    const answered = session({
      blocks: [
        block({ id: "u1", role: "user", text: "run it" }),
        block({ id: "a1", role: "assistant", text: "Done." }),
      ],
    });
    const stopped = session({
      blocks: [
        block({ id: "u1", role: "user", text: "run it" }),
        block({
          id: "s1",
          role: "system",
          text: "Stopped",
          notice: "interrupt",
        }),
      ],
    });

    expect(turnNeedsNoResponseNotice(answered, false)).toBe(false);
    expect(turnNeedsNoResponseNotice(stopped, false)).toBe(false);
    expect(turnNeedsNoResponseNotice(answered, true)).toBe(false);
  });
});
