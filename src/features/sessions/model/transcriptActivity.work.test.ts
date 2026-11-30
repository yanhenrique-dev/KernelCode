import { describe, expect, it } from "vitest";
import type { Block } from "./session";
import { interruptMessage } from "./inFlight";
import {
  activityPhaseTitle,
  activityStillRunning,
  buildActivityPhases,
  firstFoldableIndex,
  foldableWork,
  foldedBlocks,
  groupTurnItems,
  lastActivityIndex,
  workKind,
  workSummaryLine,
} from "./transcriptActivity";
import {
  irc,
  note,
  shell,
  status,
  thought,
} from "../../../test/fixtures/transcriptBlocks";

describe("the settled work trail", () => {
  const agent = (id: string, name = "Correctness review"): Block => ({
    id,
    role: "tool",
    text: name,
    tool: { kind: "agent", title: name, status: "completed" },
  });

  it("keeps a status row inside the surrounding work, live or settled", () => {
    for (const options of [undefined, { settled: false }, { settled: true }]) {
      const items = groupTurnItems(
        [shell("a"), status("st"), shell("b")],
        options,
      );
      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({
        type: "activity",
        blocks: [{ id: "a" }, { id: "st" }, { id: "b" }],
      });
    }
  });

  it("keeps an interjection on its own row while live, folds it in once settled", () => {
    const turn = [shell("a"), irc("i1"), shell("b")];
    expect(groupTurnItems(turn).map((item) => item.type)).toEqual([
      "activity",
      "block",
      "activity",
    ]);
    const items = groupTurnItems(turn, { settled: true });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      type: "activity",
      blocks: [{ id: "a" }, { id: "i1" }, { id: "b" }],
    });
  });

  it("pins a delegated run while live, folds it into the trail once settled", () => {
    const turn = [shell("a"), agent("ag"), shell("b")];
    expect(groupTurnItems(turn).map((item) => item.type)).toEqual([
      "activity",
      "subagents",
      "activity",
    ]);
    const items = groupTurnItems(turn, { settled: true });
    expect(items).toHaveLength(1);
    if (items[0]?.type !== "activity") throw new Error("expected activity");
    expect(items[0].blocks.map((block) => block.id)).toEqual(["a", "ag", "b"]);
    expect(workSummaryLine(items[0].blocks)).toBe(
      "Ran 2 commands · Ran a subagent",
    );
  });

  it("keeps a failed run on its own row once settled, outside the fold", () => {
    const items = groupTurnItems(
      [
        { id: "u", role: "user", text: "go" },
        shell("t1"),
        agent("ag", "Correctness review"),
        {
          id: "dead",
          role: "tool",
          text: "Quality review",
          tool: { kind: "agent", title: "Quality review", status: "failed" },
        },
        shell("t2"),
        { id: "done", role: "assistant", text: "It could not finish." },
      ],
      { settled: true },
    );
    expect(items.map((item) => item.type)).toEqual([
      "block",
      "activity",
      "subagents",
      "activity",
      "block",
    ]);
    // The fold spans the failed run's row, which the transcript parks under
    // the fold line rather than collapsing into it — so the reason it died
    // stays one click away, exactly as it was while live.
    const fold = foldableWork(items)!;
    expect(fold).toEqual({ start: 1, end: 3 });
    expect(foldedBlocks(items, fold).map((block) => block.id)).toEqual([
      "t1",
      "ag",
      "t2",
    ]);
  });

  it("spans the whole trail once settled, status rows and notes included", () => {
    const items = groupTurnItems(
      [
        { id: "u", role: "user", text: "go" },
        shell("t1"),
        status("st"),
        shell("t2"),
        irc("i1"),
        irc("i2"),
        shell("t3"),
        { id: "done", role: "assistant", text: "All set." },
      ],
      { settled: true },
    );
    const fold = foldableWork(items);
    expect(fold).toEqual({ start: 1, end: 1 });
    const folded = foldedBlocks(items, fold!);
    expect(folded.map((block) => block.id)).toEqual([
      "t1",
      "st",
      "t2",
      "i1",
      "i2",
      "t3",
    ]);
    const summary = workSummaryLine(folded);
    expect(summary).toBe("Ran 3 commands · 2 notes");
    expect(summary).not.toContain("Advisor reviewed");
  });

  it("leaves notes that arrive after the answer as their own trail under it", () => {
    const items = groupTurnItems(
      [
        { id: "u", role: "user", text: "go" },
        shell("t1"),
        { id: "done", role: "assistant", text: "All set." },
        irc("i1"),
        irc("i2"),
      ],
      { settled: true },
    );
    expect(items.map((item) => item.type)).toEqual([
      "block",
      "activity",
      "block",
      "activity",
    ]);
    // The fold covers the work the answer answered for; the answer itself and
    // the notes after it stay out.
    expect(foldableWork(items)).toEqual({ start: 1, end: 1 });
    const trailing = items[3];
    if (trailing?.type !== "activity") throw new Error("expected activity");
    const phases = buildActivityPhases(trailing.blocks);
    expect(phases).toHaveLength(1);
    expect(phases[0].kind).toBe("note");
    expect(activityPhaseTitle(phases[0])).toBe("2 notes");
    expect(workKind(trailing.blocks)).toBe("note");
  });

  it("keeps the answer Claude yielded with above what a background task wakes it to say", () => {
    const background: Block = {
      ...shell("bg"),
      tool: {
        kind: "shell",
        title: "bash ls",
        status: "completed",
        background: true,
      },
    };
    const items = groupTurnItems(
      [
        { id: "u", role: "user", text: "go" },
        shell("t1"),
        { id: "note", role: "assistant", text: "Updating the state file." },
        shell("t2"),
        { id: "answer", role: "assistant", text: "Two new findings." },
        background,
        {
          id: "late",
          role: "assistant",
          text: "Stray command, nothing to do.",
        },
      ],
      { settled: true },
    );
    const fold = foldableWork(items)!;
    expect(foldedBlocks(items, fold).map((block) => block.id)).toEqual([
      "t1",
      "note",
      "t2",
    ]);
    expect(items.slice(fold.end + 1).map((item) => item.type)).toEqual([
      "block",
      "activity",
      "block",
    ]);
  });

  it("keeps a yielded answer visible when status precedes the background tool", () => {
    const items = groupTurnItems(
      [
        shell("before"),
        { id: "answer", role: "assistant", text: "The initial answer." },
        status("after-yield"),
        {
          ...shell("background"),
          tool: { kind: "shell", background: true, status: "completed" },
        },
        { id: "late", role: "assistant", text: "The follow-up." },
      ],
      { settled: true },
    );
    const fold = foldableWork(items)!;
    expect(foldedBlocks(items, fold).map((block) => block.id)).toEqual([
      "before",
    ]);
    expect(items.slice(fold.end + 1).map((item) => item.type)).toEqual([
      "block",
      "activity",
      "block",
    ]);
  });

  it("lets the settled fold reach across an interjection that stops it live", () => {
    const turn: Block[] = [
      { id: "u", role: "user", text: "go" },
      shell("t1"),
      note("mid", "Halfway there."),
      irc("i1"),
      shell("t2"),
      note("done", "All set."),
    ];
    // Live: the interjection stands alone and bounds the fold.
    expect(foldableWork(groupTurnItems(turn))).toEqual({ start: 4, end: 4 });
    // Settled: it joins the trail and the fold spans the turn's work.
    const items = groupTurnItems(turn, { settled: true });
    const fold = foldableWork(items)!;
    expect(fold).toEqual({ start: 1, end: 3 });
    expect(foldedBlocks(items, fold).map((block) => block.id)).toEqual([
      "t1",
      "mid",
      "i1",
      "t2",
    ]);
  });

  it("never counts a status row as running work", () => {
    expect(activityStillRunning([status("st")])).toBe(false);
    expect(
      activityStillRunning([
        shell("done"),
        status("st"),
        status("st2", "Working on it"),
      ]),
    ).toBe(false);
  });

  it("keeps an error outside the trail after a completed call, live or settled", () => {
    const turn: Block[] = [
      { id: "u", role: "user", text: "go" },
      shell("t1"),
      {
        id: "e1",
        role: "system",
        text: "Provider connection lost",
        notice: "error",
      },
      { id: "done", role: "assistant", text: "It failed." },
    ];
    for (const options of [undefined, { settled: false }, { settled: true }]) {
      const items = groupTurnItems(turn, options);
      expect(items.map((item) => item.type)).toEqual([
        "block",
        "activity",
        "block",
        "block",
      ]);
      expect(items[2]).toMatchObject({ type: "block", block: { id: "e1" } });
      // And on the bare sequence — user, done call, error — all the same.
      expect(
        groupTurnItems(turn.slice(0, 3), options).map((item) => item.type),
      ).toEqual(["block", "activity", "block"]);
    }
    // And the fold the answer puts away stops short of the error's row.
    const items = groupTurnItems(turn, { settled: true });
    const fold = foldableWork(items)!;
    expect(foldedBlocks(items, fold).map((block) => block.id)).toEqual(["t1"]);
  });

  it("keeps a persisted interrupt outside the trail even without the tag", () => {
    const items = groupTurnItems(
      [
        shell("a"),
        { id: "int", role: "system", text: interruptMessage() },
        shell("b"),
      ],
      { settled: true },
    );
    expect(items.map((item) => item.type)).toEqual([
      "activity",
      "block",
      "activity",
    ]);
  });

  it("labels a group that only reported status", () => {
    const statuses = [status("s1"), status("s2", "Working on it")];
    expect(workSummaryLine(statuses)).toBe("Status update");
    const phases = buildActivityPhases(statuses);
    expect(activityPhaseTitle(phases[0])).toBe("Status update");
    expect(workKind(statuses)).toBe("note");
    // A thought among the statuses still reads as thinking, not a status line.
    expect(workSummaryLine([status("s1"), thought("r1")])).toBe("Thought");
  });
});

describe("foldableWork", () => {
  const items = (blocks: Block[]) => groupTurnItems(blocks);

  it("folds the work the agent has already answered for", () => {
    const turn = items([
      { id: "u", role: "user", text: "go" },
      shell("c1"),
      note("n1", "Checking the other half now."),
      shell("c2"),
      { id: "done", role: "assistant", text: "All set." },
    ]);
    const fold = foldableWork(turn);
    expect(fold).toEqual({ start: 1, end: 3 });
    expect(foldedBlocks(turn, fold!).map((block) => block.id)).toEqual([
      "c1",
      "n1",
      "c2",
    ]);
  });

  it("keeps both answers visible when a turn carries two prompts", () => {
    const turn = items([
      { id: "u1", role: "user", text: "oi" },
      { id: "u2", role: "user", text: "oi", sentAt: 1 },
      note("r1", "first"),
      note("a1", "First answer."),
      note("r2", "second"),
      note("a2", "Second answer."),
    ]);
    expect(foldableWork(turn)).toBeUndefined();
  });

  it("leaves work the agent has not answered for alone", () => {
    expect(
      foldableWork(items([{ id: "u", role: "user", text: "go" }, shell("c1")])),
    ).toBeUndefined();
    expect(
      foldableWork(
        items([
          { id: "u", role: "user", text: "go" },
          { id: "a", role: "assistant", text: "On it." },
          shell("c1"),
        ]),
      ),
    ).toBeUndefined();
  });

  it("keeps the live group outside the fold while the agent works on", () => {
    const turn = items([
      { id: "u", role: "user", text: "go" },
      shell("c1"),
      note("n1", "That worked. Running the tests."),
      shell("c2", "pending"),
    ]);
    expect(foldableWork(turn)).toEqual({ start: 1, end: 1 });
  });

  it("never folds a plan or anything under it", () => {
    const turn = items([
      { id: "u", role: "user", text: "go" },
      shell("c1"),
      { id: "p", role: "plan", text: "## Plan" },
      shell("c2"),
      { id: "done", role: "assistant", text: "Built it." },
    ]);
    expect(foldableWork(turn)).toEqual({ start: 3, end: 3 });
  });

  it("uses an interjection as a hard boundary between answered work phases", () => {
    const turn = items([
      shell("before"),
      note("answer", "The complete answer."),
      {
        id: "advisor",
        role: "system",
        text: "Check the fallback.",
        interjection: { customType: "advisor", severity: "nit" },
      },
      shell("after"),
      note("ack", "Checked."),
    ]);
    const fold = foldableWork(turn)!;

    expect(fold).toEqual({ start: 3, end: 3 });
    expect(foldedBlocks(turn, fold).map((block) => block.id)).toEqual([
      "after",
    ]);
  });

  it("leaves an approval attached to earlier work outside the fold", () => {
    const turn = items([
      shell("pending", "pending", { requestId: 1 }),
      note("n1", "I need permission to run that command."),
    ]);
    expect(foldableWork(turn)).toBeUndefined();
  });

  it("does not swallow an earlier approval when later work folds", () => {
    const turn = items([
      shell("pending", "pending", { requestId: 1 }),
      note("n1", "Checking something else meanwhile."),
      shell("finished"),
      note("n2", "That check passed."),
    ]);
    const fold = foldableWork(turn)!;
    expect(foldedBlocks(turn, fold).map((block) => block.id)).toEqual([
      "n1",
      "finished",
    ]);
  });

  it("folds work normally once its approval has been resolved", () => {
    const turn = items([
      shell("approved", "completed", { requestId: 1, decided: "allow" }),
      note("n1", "The command succeeded."),
    ]);
    expect(foldableWork(turn)).toEqual({ start: 0, end: 0 });
  });

  it("gives the fold line a place to sit before there is a fold", () => {
    const turn = items([{ id: "u", role: "user", text: "go" }, shell("c1")]);
    expect(foldableWork(turn)).toBeUndefined();
    expect(firstFoldableIndex(turn)).toBe(1);
    expect(
      firstFoldableIndex(items([{ id: "u", role: "user", text: "go" }])),
    ).toBe(-1);
  });

  it("has nothing to fold in a turn that only answered", () => {
    expect(
      foldableWork(
        items([
          { id: "u", role: "user", text: "go" },
          { id: "a", role: "assistant", text: "Here you go." },
        ]),
      ),
    ).toBeUndefined();
  });
});

describe("lastActivityIndex", () => {
  it("points at the fold that sits under the final answer", () => {
    const items = groupTurnItems([
      { id: "u", role: "user", text: "go" },
      shell("a"),
      { id: "p", role: "plan", text: "## Plan" },
      shell("b"),
      { id: "done", role: "assistant", text: "Done." },
    ]);
    expect(lastActivityIndex(items)).toBe(3);
  });

  it("returns -1 for a turn that ran no tools", () => {
    expect(
      lastActivityIndex(
        groupTurnItems([{ id: "a", role: "assistant", text: "Hi." }]),
      ),
    ).toBe(-1);
  });
});
