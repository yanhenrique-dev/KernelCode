import { describe, expect, it } from "vitest";
import type { Block } from "./session";
import {
  activityPhaseTitle,
  activityStillRunning,
  buildActivityPhases,
  foldedBlocks,
  foldableWork,
  groupTurnItems,
  hasRunningSubagent,
  isSubagentBlock,
  subagentBrief,
  subagentFailureSummary,
  subagentName,
} from "./transcriptActivity";
import {
  edit,
  note,
  read,
  search,
  shell,
  thought,
} from "../../../test/fixtures/transcriptBlocks";

describe("buildActivityPhases", () => {
  it("resets the dominant work tally when narration starts a new group", () => {
    const phases = buildActivityPhases([
      edit("e1"),
      edit("e2"),
      edit("e3"),
      note("n1", "Checking the result."),
      read("r1"),
      shell("c1"),
    ]);
    expect(phases.map((phase) => phase.kind)).toEqual(["edit", "run"]);
    expect(phases[1].headline?.id).toBe("n1");
  });

  it("groups a run of calls under the line that introduced it", () => {
    const phases = buildActivityPhases([
      note("n1", "Now I need to find the theme provider."),
      search("s1"),
      read("r1", "src/globals.css"),
      read("r2", "src/layout.tsx"),
      note("n2", "Updating the dark mode tokens."),
      edit("e1", "src/globals.css"),
      edit("e2", "src/theme.ts"),
    ]);
    expect(phases).toHaveLength(2);
    expect(phases[0]).toMatchObject({
      kind: "research",
      headline: { id: "n1" },
    });
    expect(phases[0].steps.map((block) => block.id)).toEqual([
      "s1",
      "r1",
      "r2",
    ]);
    expect(phases[1]).toMatchObject({ kind: "edit", headline: { id: "n2" } });
    expect(phases[1].steps.map((block) => block.id)).toEqual(["e1", "e2"]);
  });

  it("keeps a run of mixed work in one group", () => {
    const phases = buildActivityPhases([
      read("r1", "a.ts"),
      read("r2", "b.ts"),
      edit("e1", "a.ts"),
      edit("e2", "b.ts"),
      shell("c1"),
    ]);
    expect(phases).toHaveLength(1);
    expect(phases[0].kind).toBe("edit");
    expect(phases[0].steps.map((block) => block.id)).toEqual([
      "r1",
      "r2",
      "e1",
      "e2",
      "c1",
    ]);
  });

  it("folds a lone uninvited call into the group before it", () => {
    const phases = buildActivityPhases([
      edit("e1", "a.ts"),
      read("r1", "a.ts"),
      edit("e2", "b.ts"),
    ]);
    expect(phases).toHaveLength(1);
    expect(phases[0].kind).toBe("edit");
    expect(phases[0].steps.map((block) => block.id)).toEqual([
      "e1",
      "r1",
      "e2",
    ]);
  });

  it("keeps a group the agent announced out of that fold", () => {
    const phases = buildActivityPhases([
      read("r1"),
      note("n1", "Now the edit."),
      edit("e1"),
    ]);
    expect(phases).toHaveLength(2);
    expect(phases[1]).toMatchObject({ kind: "edit", headline: { id: "n1" } });
  });

  it("keeps a second paragraph as a step rather than a group of its own", () => {
    const phases = buildActivityPhases([
      note("n1", "First."),
      note("n2", "Second."),
      read("r1"),
    ]);
    expect(phases).toHaveLength(1);
    expect(phases[0]).toMatchObject({
      kind: "research",
      headline: { id: "n1" },
    });
    expect(phases[0].steps.map((block) => block.id)).toEqual(["n2", "r1"]);
  });

  it("gives a turn that only thought a group to sit in", () => {
    const phases = buildActivityPhases([thought("r")]);
    expect(phases).toHaveLength(1);
    expect(phases[0]).toMatchObject({ kind: "think", headline: undefined });
    expect(phases[0].steps.map((block) => block.id)).toEqual(["r"]);
  });

  it("keeps reasoning inside the group instead of titling it", () => {
    const phases = buildActivityPhases([
      thought("t1"),
      search("s1"),
      thought("t2"),
      search("s2"),
    ]);
    expect(phases).toHaveLength(1);
    expect(phases[0]).toMatchObject({ kind: "research", headline: undefined });
    expect(phases[0].steps.map((block) => block.id)).toEqual([
      "t1",
      "s1",
      "t2",
      "s2",
    ]);
  });

  it("keeps a thought between two kinds of work inside the group", () => {
    const phases = buildActivityPhases([
      read("r1", "a.ts"),
      read("r2", "b.ts"),
      thought("t1", "Now to apply the change."),
      edit("e1", "a.ts"),
      edit("e2", "b.ts"),
    ]);
    expect(phases).toHaveLength(1);
    expect(phases[0].steps.map((block) => block.id)).toEqual([
      "r1",
      "r2",
      "t1",
      "e1",
      "e2",
    ]);
  });

  it("lets the agent's own words title a group that opened on a thought", () => {
    const phases = buildActivityPhases([
      thought("t1"),
      note("n1", "Looking for the theme provider."),
      search("s1"),
    ]);
    expect(phases).toHaveLength(1);
    expect(phases[0]).toMatchObject({
      kind: "research",
      headline: { id: "n1" },
      id: "t1",
    });
    expect(phases[0].steps.map((block) => block.id)).toEqual(["t1", "s1"]);
  });
});

describe("activityPhaseTitle", () => {
  const title = (blocks: Block[], live = false) =>
    activityPhaseTitle(buildActivityPhases(blocks)[0], live);

  it("uses the agent's own line when it wrote one", () => {
    expect(
      title([
        note("n1", "**Found it** — the tokens live in `globals.css`."),
        read("r1"),
      ]),
    ).toBe("Found it — the tokens live in globals.css.");
  });

  it("titles a group by its calls when the agent's line is only punctuation", () => {
    expect(title([note("n1", "."), read("r1", "a.ts")])).toBe("Read a.ts");
    expect(title([note("n1", " … "), read("r1", "a.ts")])).toBe("Read a.ts");
  });

  it("says what the calls add up to, in the tense of the moment", () => {
    expect(title([read("r1", "a.ts"), read("r2", "b.ts")], true)).toBe(
      "Reading 2 files",
    );
    expect(title([read("r1", "a.ts"), read("r2", "b.ts")])).toBe(
      "Read 2 files",
    );
    expect(title([read("r1", "src/index.css")])).toBe("Read index.css");
    expect(title([search("s1"), search("s2")])).toBe("Searched the project");
    expect(title([search("s1"), read("r1")])).toBe("Explored the project");
    expect(title([edit("e1", "a.ts"), edit("e2", "b.ts")])).toBe(
      "Edited 2 files",
    );
    expect(title([shell("a"), shell("b")])).toBe("Ran 2 commands");
    expect(title([shell("a")], true)).toBe("Running a command");
  });

  it("adds up a group of mixed work, one clause per kind", () => {
    expect(
      title([
        shell("c1"),
        shell("c2"),
        shell("c3"),
        search("s1"),
        edit("e1", "a.ts"),
        edit("e2", "b.ts"),
      ]),
    ).toBe("Ran 3 commands · Searched the project · Edited 2 files");
  });

  it("summarises readable historical Codex shell rows by their inferred work", () => {
    const storedCodexTool = (id: string, text: string): Block => ({
      id,
      role: "tool",
      text,
      tool: { kind: "execute", title: text, status: "completed" },
    });

    expect(
      title([
        storedCodexTool(
          "r1",
          `/bin/zsh -lc "sed -n '1,120p' src/lib/paths.ts
sed -n '330,430p' src/lib/harness/codexProtocol.test.ts"`,
        ),
        storedCodexTool(
          "r2",
          `/bin/zsh -lc "nl -ba src/lib/harness/apply.ts | sed -n '520,620p'"`,
        ),
        storedCodexTool("run", "/bin/zsh -lc 'npm test'"),
      ]),
    ).toBe("Read 2 files · Ran a command");
  });

  it("puts only the call in flight in the present tense", () => {
    expect(
      title([edit("e1", "a.ts"), edit("e2", "b.ts"), shell("c1")], true),
    ).toBe("Edited 2 files · Running a command");
  });

  it("still names the shapes of work on their own", () => {
    expect(
      title(
        [
          {
            id: "ag",
            role: "tool",
            text: "Explore the auth module",
            tool: {
              kind: "agent",
              title: "Explore the auth module",
              status: "in_progress",
            },
          },
        ],
        true,
      ),
    ).toBe("Running a subagent");
  });
});

describe("running subagents", () => {
  const agent = (id: string, status = "in_progress"): Block => ({
    id,
    role: "tool",
    text: "Explore the auth module",
    tool: { kind: "agent", title: "Explore the auth module", status },
  });

  it("counts a subagent in the group it ran in", () => {
    const phases = buildActivityPhases([read("r1"), agent("ag")]);
    expect(phases).toHaveLength(1);
    expect(activityPhaseTitle(phases[0], true)).toBe(
      "Read App.tsx · Running a subagent",
    );
  });

  it("flags a live subagent until the tool completes", () => {
    expect(hasRunningSubagent([agent("ag")])).toBe(true);
    expect(activityStillRunning([agent("ag")])).toBe(true);
    expect(hasRunningSubagent([agent("ag", "completed")])).toBe(false);
    expect(activityStillRunning([agent("ag", "completed")])).toBe(false);
  });

  it("surfaces failed subagents in activity summaries", () => {
    expect(subagentFailureSummary([agent("one", "failed")])).toBe(
      "Subagent failed",
    );
    expect(
      subagentFailureSummary([agent("one", "failed"), agent("two", "error")]),
    ).toBe("2 subagents failed");
    expect(
      activityPhaseTitle(buildActivityPhases([agent("one", "failed")])[0]),
    ).toBe("Subagent failed");
  });
});

describe("the subagent stack", () => {
  const agent = (
    id: string,
    name = "Correctness review",
    status = "in_progress",
  ): Block => ({
    id,
    role: "tool",
    text: name,
    tool: { kind: "agent", title: name, status },
  });

  it("gives delegated runs their own item instead of folding them into work", () => {
    const items = groupTurnItems([
      { id: "note", role: "assistant", text: "I will run two reviews." },
      agent("a1", "Correctness review"),
      agent("a2", "Quality review"),
      shell("s1"),
    ]);

    expect(items.map((item) => item.type)).toEqual([
      "block",
      "subagents",
      "activity",
    ]);
    const stack = items[1];
    expect(stack.type === "subagents" && stack.blocks).toHaveLength(2);
  });

  it("starts a fresh stack when the agent narrates between spawns", () => {
    const items = groupTurnItems([
      agent("a1", "Correctness review"),
      { id: "note", role: "assistant", text: "Adding one more." },
      agent("a2", "Quality review"),
    ]);

    expect(items.map((item) => item.type)).toEqual([
      "subagents",
      "block",
      "subagents",
    ]);
  });

  it("folds across a stack, so the turn's status line stays at the top", () => {
    const items = groupTurnItems([
      { id: "lead", role: "assistant", text: "Running two reviews." },
      agent("a1"),
      shell("s1"),
      { id: "answer", role: "assistant", text: "Both agree." },
    ]);
    const fold = foldableWork(items);

    expect(fold).toBeDefined();
    // The stack does not cut the fold short: it starts at the turn's first
    // work, which is where the "working for" line sits.
    expect(fold!.start).toBe(0);
    expect(items.slice(fold!.start, fold!.end + 1).map((i) => i.type)).toEqual([
      "block",
      "subagents",
      "activity",
    ]);
    // The stack keeps its own rows, so it is not part of what the fold
    // collapses or summarises.
    expect(foldedBlocks(items, fold!).map((block) => block.id)).toEqual([
      "lead",
      "s1",
    ]);
  });

  it("shortens a run named with its whole brief, keeping the brief intact", () => {
    const briefed = agent(
      "a1",
      "Independently review the current repository's recent changes for correctness and regressions. Inspect the uncommitted diff.",
    );

    expect(subagentName(briefed)).toBe(
      "Independently review the current repository's recent\u2026",
    );
    expect(subagentName(briefed).length).toBeLessThanOrEqual(57);
    expect(subagentBrief(briefed)).toContain("Inspect the uncommitted diff.");
  });

  it("names a run from its description, without the tool's own prefix", () => {
    expect(subagentName(agent("a1", "Task: Correctness review"))).toBe(
      "Correctness review",
    );
    expect(
      subagentName({
        ...agent("a1", "Explore"),
        agentRun: { name: "Quality review", steps: [] },
      }),
    ).toBe("Quality review");
    expect(isSubagentBlock(agent("a1"))).toBe(true);
    expect(isSubagentBlock(shell("s1"))).toBe(false);
  });
});
