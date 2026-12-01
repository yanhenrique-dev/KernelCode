import { describe, expect, it } from "vitest";
import {
  appendPreparingHandoff,
  appendReadyHandoff,
  buildDeterministicHandoff,
  buildHandoffComposerCard,
  completeHandoff,
  consumeHandoff,
  isPreparingHandoff,
  lastHandoffBlock,
  pendingComposerSwitch,
  pendingHandoff,
  planComposerSwitch,
  sessionChildHarnesses,
  sessionThroughTurn,
  stripGoalSections,
  userMessagesAfterHandoff,
  wrapHandoffPrompt,
} from "./handoff";
import {
  newSession,
  type Block,
  type HarnessId,
  type Session,
} from "./session";

/** Legacy harness names kept by these fixtures; the model now stores ids. */
const harness = (id: string) => id as unknown as HarnessId;

function sessionWith(blocks: Block[], extra?: Partial<Session>): Session {
  return {
    ...newSession(harness("cursor"), "/tmp/project"),
    blocks,
    ...extra,
  };
}

const user = (id: string, text: string, extra?: Partial<Block>): Block => ({
  id,
  role: "user",
  text,
  ...extra,
});

describe("handoff block lookup", () => {
  it("finds the last divider and ignores earlier ones", () => {
    const first = appendPreparingHandoff(
      sessionWith([user("u1", "go")]),
      harness("cursor"),
      harness("claude"),
    );
    const last = appendReadyHandoff(
      first,
      harness("claude"),
      harness("fx"),
      "brief",
    );
    expect(lastHandoffBlock(last.blocks)?.handoff).toEqual({
      from: "claude",
      to: "fx",
      status: "ready",
      pending: true,
    });
  });

  it("keeps a preparing divider from enabling the child harness set", () => {
    let session = sessionWith([user("u1", "go")]);
    session = appendPreparingHandoff(
      session,
      harness("cursor"),
      harness("claude"),
    );
    expect(isPreparingHandoff(session)).toBe(true);
    expect(sessionChildHarnesses({ ...session, harness: harness("claude") }).sort()).toEqual([
      "claude",
      "cursor",
    ]);

    session = completeHandoff(session, "Left: tests");
    expect(isPreparingHandoff(session)).toBe(false);
  });

  it("returns the session unchanged when there is no divider to patch", () => {
    const session = sessionWith([user("u1", "go")]);
    expect(completeHandoff(session, "brief")).toBe(session);
    expect(consumeHandoff(session)).toBe(session);
  });
});

describe("handoff pending brief", () => {
  it("falls back to the deterministic brief when the divider text is empty", () => {
    const session = appendReadyHandoff(
      sessionWith([user("u1", "go")]),
      harness("cursor"),
      harness("fx"),
      "",
    );
    expect(pendingHandoff(session)?.text).toContain("User: go");
  });

  it("stops offering a ready divider once the incoming turn consumed it", () => {
    const session = appendReadyHandoff(
      sessionWith([user("u1", "go")]),
      harness("cursor"),
      harness("fx"),
      "Session so far: go",
    );
    expect(pendingHandoff(session)).not.toBeNull();
    expect(pendingHandoff(consumeHandoff(session))).toBeNull();
  });

  it("prefers the saved CI context over the visible text after the divider", () => {
    const session = appendReadyHandoff(
      sessionWith([user("u1", "go")]),
      harness("cursor"),
      harness("fx"),
      "brief",
    );
    const withRepair: Session = {
      ...session,
      blocks: [
        ...session.blocks,
        user("u2", "Fix the check", { ciContext: "Checked commit: abc123" }),
        user("u3", "   "),
      ],
    };
    expect(userMessagesAfterHandoff(withRepair)).toEqual([
      "Checked commit: abc123",
    ]);
    expect(userMessagesAfterHandoff(sessionWith([user("u1", "go")]))).toEqual(
      [],
    );
  });
});

describe("composer switch planning", () => {
  it("restores both provider ids when the user switches back", () => {
    const session = sessionWith([user("u1", "go")], {
      harness: harness("fx"),
      pendingSwitch: {
        from: harness("cursor"),
        fromModel: "cursor:composer-2",
        fromSettings: {},
        fromProviderSessionId: "acp-1",
        fromProviderAccountId: "acct-1",
      },
    });
    expect(planComposerSwitch(session, harness("cursor"))).toEqual({
      kind: "revert",
      restoreProviderSessionId: "acp-1",
      restoreProviderAccountId: "acct-1",
    });
  });

  it("keeps an armed switch while retargeting the next harness", () => {
    const pending = {
      from: harness("cursor"),
      fromModel: "cursor:composer-2",
      fromSettings: {},
      skipOutgoingRecap: true,
    };
    const session = sessionWith([user("u1", "go")], {
      harness: harness("fx"),
      pendingSwitch: pending,
    });
    expect(planComposerSwitch(session, harness("claude"))).toEqual({
      kind: "arm",
      pending,
    });
  });

  it("marks a new switch as recap-free when the provider hit its limit", () => {
    const session = sessionWith([user("u1", "go")], {
      usageLimit: { resetsAt: 1 },
    });
    expect(planComposerSwitch(session, harness("fx"))).toMatchObject({
      kind: "arm",
      pending: { from: "cursor", skipOutgoingRecap: true },
    });
  });

  it("only reports a switch that retires the current harness", () => {
    const pending = {
      from: harness("cursor"),
      fromModel: "cursor:composer-2",
      fromSettings: {},
    };
    expect(
      pendingComposerSwitch(
        sessionWith([user("u1", "go")], {
          harness: harness("cursor"),
          pendingSwitch: pending,
        }),
      ),
    ).toBeNull();
    expect(
      pendingComposerSwitch(
        sessionWith([user("u1", "go")], {
          harness: harness("fx"),
          pendingSwitch: pending,
        }),
      ),
    ).toBe(pending);
  });

  it("returns the same session when the turn is absent or empty", () => {
    const session = sessionWith([user("u1", "go")]);
    expect(sessionThroughTurn(session, [])).toBe(session);
    expect(
      sessionThroughTurn(session, [user("missing", "not here")]),
    ).toBe(session);
  });
});

describe("deterministic recap formatting", () => {
  it("strips Goal headings and inline Goal lines only", () => {
    expect(
      stripGoalSections(
        "## Goal\nnew request\n\n## Session so far\nUser: old request",
      ),
    ).toBe("## Session so far\nUser: old request");
    expect(stripGoalSections("Goal: new request\nnext line")).toBe("next line");
    expect(stripGoalSections("  \n  ")).toBe("");
  });

  it("caps the edited-files section at forty entries", () => {
    const edits: Block[] = Array.from({ length: 45 }, (_, index) => ({
      id: `edit-${index}`,
      role: "tool",
      text: `Edited src/file-${index}.ts`,
      tool: {
        title: `Edited src/file-${index}.ts`,
        kind: "edit",
        preview: {
          kind: "write",
          path: `/tmp/project/src/file-${index}.ts`,
        },
      },
    }));
    const brief = buildDeterministicHandoff(sessionWith(edits));
    const files = brief
      .split("\n")
      .filter((line) => line.startsWith("- Edited src/file-"));
    expect(files).toHaveLength(40);
    expect(files[0]).toContain("file-0.ts");
    expect(files.at(-1)).toContain("file-39.ts");
  });

  it("omits the request from the recap when it is already the last user block", () => {
    const session = sessionWith([
      user("u1", "first"),
      user("u2", "switch now"),
    ]);
    const brief = buildDeterministicHandoff(session, "switch now");
    expect(brief).toContain("User: first");
    expect(brief).not.toContain("switch now");
  });
});

describe("handoff composer card edge cases", () => {
  it("truncates a long request and drops empty optional fields", () => {
    const card = buildHandoffComposerCard({
      from: harness("claude"),
      to: harness("codex"),
      brief: "brief",
      userRequest: `  ${"word ".repeat(80)}  `,
      files: [],
    });
    expect(card.request).toHaveLength(240);
    expect(card.files).toBeUndefined();
  });

  it("omits the handoff prompt section when the recap is empty", () => {
    const prompt = wrapHandoffPrompt("", harness("fx"), "hello");
    expect(prompt).toContain("hello");
    expect(prompt).toContain("Do not invent prior work.");
    expect(prompt).not.toContain("<handoff>");
  });
});
