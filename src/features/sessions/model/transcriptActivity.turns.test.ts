import { describe, expect, it } from "vitest";
import type { Block } from "./session";
import {
  activityStillRunning,
  groupMonoChatTurns,
  groupMonoTurnItems,
  groupMonoTurns,
  groupTurnItems,
  groupTurns,
  initialThinkingIndex,
  joinedTurnStart,
  monoTurnRuns,
  turnCopyText,
} from "./transcriptActivity";
import {
  completion,
  edit,
  irc,
  note,
  read,
  shell,
  status,
  thought,
} from "../../../test/fixtures/transcriptBlocks";

describe("groupMonoChatTurns", () => {
  const minute = 60 * 1000;
  const at = new Date(2026, 9, 7, 11, 0).getTime();

  it("continues the message above with a reply the Mono sends on its own", () => {
    const blocks: Block[] = [
      { id: "thanks", role: "user", text: "thanks :)", startedAt: at },
      note("welcome", "You're welcome!"),
      completion("review", at + 3 * minute),
      note("cancelled", "The review was cancelled."),
      completion("tests", at + 5 * minute),
      note("tests-done", "Tests passed."),
    ];
    const turns = groupMonoChatTurns(blocks);
    expect(turns.map((turn) => turn.map((block) => block.id))).toEqual([
      ["thanks", "welcome", "review", "cancelled", "tests", "tests-done"],
    ]);
    expect(
      monoTurnRuns(turns[0]).map((run) => run.map((block) => block.id)),
    ).toEqual([
      ["thanks", "welcome"],
      ["review", "cancelled"],
      ["tests", "tests-done"],
    ]);
  });

  it("starts a new message where the transcript marks a new stretch", () => {
    const blocks: Block[] = [
      { id: "thanks", role: "user", text: "thanks :)", startedAt: at },
      note("welcome", "You're welcome!"),
      completion("review", at + 90 * minute),
      note("cancelled", "The review was cancelled."),
    ];
    expect(groupMonoChatTurns(blocks)).toHaveLength(2);
  });

  it("keeps the user's own messages and habit reports as their own turns", () => {
    const blocks: Block[] = [
      { id: "first", role: "user", text: "First", startedAt: at },
      note("first-answer", "Done."),
      { id: "second", role: "user", text: "Second", startedAt: at + minute },
      note("second-answer", "Done."),
      {
        id: "habit",
        role: "assistant",
        text: "Morning report",
        monoHabit: { id: "h", name: "Morning", at: at + 2 * minute },
      },
      completion("review", at + 3 * minute),
      note("cancelled", "The review was cancelled."),
    ];
    expect(groupMonoChatTurns(blocks).map((turn) => turn[0].id)).toEqual([
      "first",
      "second",
      "habit",
      "review",
    ]);
  });
});

describe("groupMonoTurnItems", () => {
  it("keeps a queued message promoted to a new turn separate and hides its process", () => {
    const blocks: Block[] = [
      { id: "first", role: "user", text: "First request", startedAt: 1 },
      note("first-answer", "Done."),
      {
        id: "queued",
        role: "user",
        text: "Next request",
        sentAt: 10,
        startedAt: 20,
      },
      note("intro", "Checking the next request."),
      shell("next-work", "in_progress"),
    ];
    const turns = groupMonoTurns(blocks);
    expect(turns).toHaveLength(2);
    expect(groupMonoTurnItems(turns[1], { live: true })).toMatchObject([
      { type: "block", block: { id: "queued" } },
      {
        type: "activity",
        blocks: [{ id: "intro" }, { id: "next-work" }],
      },
    ]);
  });

  it("keeps replies after mid-turn follow-ups visible while tools continue", () => {
    const blocks: Block[] = [
      { id: "user", role: "user", text: "Review the PR" },
      note("intro", "I will inspect the files."),
      shell("first"),
      { id: "status", role: "user", text: "What are you doing?", sentAt: 10 },
      note("status-reply", "I am checking browser security."),
      shell("second", "in_progress"),
      { id: "stop", role: "user", text: "You can stop", sentAt: 20 },
      note("stop-reply", "Stopping the background review now."),
      shell("cancel", "in_progress"),
    ];
    for (const live of [true, false]) {
      const items = groupMonoTurnItems(blocks, { live });
      expect(
        items.flatMap((item) =>
          item.type === "block" && item.block.role === "assistant"
            ? [item.block.text]
            : [],
        ),
      ).toEqual([
        "I am checking browser security.",
        "Stopping the background review now.",
      ]);
    }
  });

  it("keeps live narration compact until the turn settles", () => {
    const blocks = [
      note("intro", "Checking."),
      shell("first"),
      note("reply", "The result."),
    ];
    expect(groupMonoTurnItems(blocks, { live: true })).toMatchObject([
      {
        type: "activity",
        blocks: [{ id: "intro" }, { id: "first" }, { id: "reply" }],
      },
    ]);
    expect(groupMonoTurnItems(blocks).at(-1)).toMatchObject({
      type: "block",
      block: { id: "reply" },
    });
  });

  it("keeps the opening in the chronological work group and reveals only the trailing reply", () => {
    const items = groupMonoTurnItems([
      { id: "user", role: "user", text: "Inspect" },
      note("intro", "I will inspect the files."),
      shell("first"),
      note("progress", "Now checking the result."),
      shell("second"),
      note("answer", "Everything passed."),
      note("answer-more", "Here are the details."),
    ]);
    expect(items).toMatchObject([
      { type: "block", block: { id: "user" } },
      {
        type: "activity",
        blocks: [
          { id: "intro" },
          { id: "first" },
          { id: "progress" },
          { id: "second" },
        ],
      },
      { type: "block", block: { id: "answer" } },
      { type: "block", block: { id: "answer-more" } },
    ]);
  });

  it("groups a tool-first turn without promoting its first progress note to an opening", () => {
    expect(
      groupMonoTurnItems([
        shell("first"),
        note("progress", "Trying another approach."),
        shell("second"),
        note("answer", "Done."),
      ]),
    ).toMatchObject([
      {
        type: "activity",
        blocks: [{ id: "first" }, { id: "progress" }, { id: "second" }],
      },
      { type: "block", block: { id: "answer" } },
    ]);
  });

  it("absorbs the latest narration when more tools arrive", () => {
    const blocks = [
      note("intro", "Checking."),
      shell("first"),
      note("progress", "Checking more."),
    ];
    expect(groupMonoTurnItems(blocks).at(-1)).toMatchObject({
      type: "block",
      block: { id: "progress" },
    });
    expect(
      groupMonoTurnItems([...blocks, shell("second", "in_progress")]).at(-1),
    ).toMatchObject({
      type: "activity",
      blocks: [
        { id: "intro" },
        { id: "first" },
        { id: "progress" },
        { id: "second" },
      ],
    });
  });

  it("keeps notices, cards and interjections outside the work", () => {
    const notice: Block = {
      id: "error",
      role: "system",
      notice: "error",
      text: "A command failed.",
    };
    const card: Block = { id: "plan", role: "plan", text: "The plan" };
    const incoming = irc("incoming");
    const items = groupMonoTurnItems([
      shell("first"),
      notice,
      card,
      incoming,
      shell("second"),
      note("answer", "Done."),
    ]);
    expect(items).toMatchObject([
      { type: "activity", blocks: [{ id: "first" }] },
      { type: "block", block: { id: "error" } },
      { type: "block", block: { id: "plan" } },
      { type: "block", block: { id: "incoming" } },
      { type: "activity", blocks: [{ id: "second" }] },
      { type: "block", block: { id: "answer" } },
    ]);
  });

  it("preserves a yielded reply when background work resumes", () => {
    const background: Block = {
      ...shell("background"),
      tool: { kind: "shell", status: "completed", background: true },
    };
    expect(
      groupMonoTurnItems([
        shell("first"),
        note("yielded", "The task is still running."),
        background,
        note("update", "It finished."),
      ]),
    ).toMatchObject([
      { type: "activity", blocks: [{ id: "first" }] },
      { type: "block", block: { id: "yielded" } },
      { type: "activity", blocks: [{ id: "background" }] },
      { type: "block", block: { id: "update" } },
    ]);
  });

  it("keeps direct replies and empty turns intact", () => {
    expect(groupMonoTurnItems([])).toEqual([]);
    expect(groupMonoTurnItems([note("answer", "Hello.")])).toMatchObject([
      { type: "block", block: { id: "answer" } },
    ]);
    expect(
      groupMonoTurnItems([note("answer", "Hello.")], { live: true }),
    ).toMatchObject([{ type: "activity", blocks: [{ id: "answer" }] }]);
  });

  it("keeps a final answer visible when a status ping arrives after it", () => {
    expect(
      groupMonoTurnItems([
        note("intro", "Checking."),
        shell("first"),
        note("answer", "Everything passed."),
        status("reviewed"),
      ]),
    ).toMatchObject([
      { type: "activity", blocks: [{ id: "intro" }, { id: "first" }] },
      { type: "block", block: { id: "answer" } },
      { type: "activity", blocks: [{ id: "reviewed" }] },
    ]);
  });

  it("hides new streamed narration after a previously delivered background reply", () => {
    const background: Block = {
      ...shell("background"),
      tool: { kind: "shell", status: "completed", background: true },
    };
    expect(
      groupMonoTurnItems(
        [
          shell("first"),
          note("yielded", "The task is still running."),
          background,
          note("update", "It finished."),
        ],
        { live: true },
      ),
    ).toMatchObject([
      { type: "activity", blocks: [{ id: "first" }] },
      { type: "block", block: { id: "yielded" } },
      { type: "activity", blocks: [{ id: "background" }, { id: "update" }] },
    ]);
  });
});

describe("groupTurnItems", () => {
  it("keeps consecutive shell calls in one activity stack", () => {
    const items = groupTurnItems([
      shell("a"),
      shell("b"),
      shell("c", "pending"),
    ]);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      type: "activity",
      blocks: [{ id: "a" }, { id: "b" }, { id: "c" }],
    });
  });

  it("does not split a stack when tools are waiting for approval", () => {
    const items = groupTurnItems([
      shell("a"),
      shell("b", "pending", { requestId: 1 }),
      shell("c", "pending", { requestId: 2 }),
    ]);
    expect(items).toHaveLength(1);
    expect(items[0]?.type).toBe("activity");
    if (items[0]?.type !== "activity") return;
    expect(items[0].blocks.map((block) => block.id)).toEqual(["a", "b", "c"]);
  });

  it("does not split a stack across empty assistant placeholders", () => {
    const items = groupTurnItems([
      shell("a"),
      { id: "ghost", role: "assistant", text: "", streaming: true },
      shell("b", "pending", { requestId: 1 }),
      shell("c", "pending", { requestId: 2 }),
    ]);
    expect(items).toHaveLength(1);
    expect(items[0]?.type).toBe("activity");
    if (items[0]?.type !== "activity") return;
    expect(items[0].blocks.map((block) => block.id)).toEqual(["a", "b", "c"]);
  });

  it("hides provider todo calls in favor of the shared tasks block", () => {
    const tasks: Block = {
      id: "tasks",
      role: "tasks",
      text: "[~] Implement",
      taskList: {
        items: [{ text: "Implement", status: "in_progress" }],
      },
    };
    expect(
      groupTurnItems([
        {
          id: "todo-tool",
          role: "tool",
          text: "Update TODOs",
          tool: {
            kind: "tasks",
            title: "Update TODOs",
            status: "completed",
          },
        },
        tasks,
      ]),
    ).toEqual([{ type: "block", block: tasks }]);
    expect(
      activityStillRunning([
        {
          id: "todo-tool",
          role: "tool",
          text: "Update TODOs",
          streaming: true,
          tool: { kind: "tasks", status: "pending" },
        },
      ]),
    ).toBe(false);
  });

  it("folds edits into the activity stack", () => {
    const items = groupTurnItems([shell("a"), edit("b"), shell("c")]);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      type: "activity",
      blocks: [{ id: "a" }, { id: "b" }, { id: "c" }],
    });
  });

  it("keeps an edit awaiting approval out of the stack", () => {
    const pending = edit("b");
    pending.approval = { requestId: 1 };
    const items = groupTurnItems([shell("a"), pending]);
    expect(items.map((item) => item.type)).toEqual(["activity", "block"]);
  });

  it("keeps all assistant prose outside reasoning and tool activity", () => {
    const items = groupTurnItems([
      { id: "u", role: "user", text: "cut the release" },
      { id: "a1", role: "assistant", text: "Running the checks first." },
      shell("a"),
      { id: "a2", role: "assistant", text: "Checks pass. Bumping:" },
      edit("b"),
      { id: "a3", role: "assistant", text: "Released." },
    ]);
    expect(items.map((item) => item.type)).toEqual([
      "block",
      "block",
      "activity",
      "block",
      "activity",
      "block",
    ]);
    expect(items[1]).toMatchObject({ type: "block", block: { id: "a1" } });
    expect(items[2]).toMatchObject({ type: "activity", blocks: [{ id: "a" }] });
    expect(items[3]).toMatchObject({ type: "block", block: { id: "a2" } });
    expect(items[4]).toMatchObject({ type: "activity", blocks: [{ id: "b" }] });
    expect(items[5]).toMatchObject({ type: "block", block: { id: "a3" } });
  });

  it("keeps the trailing run of prose blocks out of the stack", () => {
    const items = groupTurnItems([
      shell("a"),
      { id: "a1", role: "assistant", text: "Half" },
      { id: "a2", role: "assistant", text: "Done", streaming: true },
    ]);
    expect(items.map((item) => item.type)).toEqual([
      "activity",
      "block",
      "block",
    ]);
  });

  it("keeps prose standalone when the turn ends on a tool call", () => {
    const items = groupTurnItems([
      { id: "a1", role: "assistant", text: "Looking now." },
      shell("a"),
    ]);
    expect(items).toMatchObject([
      { type: "block", block: { id: "a1" } },
      { type: "activity", blocks: [{ id: "a" }] },
    ]);
  });

  it("keeps thinking in the stack so a long think is visible", () => {
    const items = groupTurnItems([
      { id: "r", role: "reasoning", text: "**Checking the config**" },
      shell("a"),
      { id: "done", role: "assistant", text: "Done." },
    ]);
    expect(items.map((item) => item.type)).toEqual(["activity", "block"]);
    if (items[0]?.type !== "activity") return;
    expect(items[0].blocks.map((block) => block.id)).toEqual(["r", "a"]);
  });

  it("uses assistant prose as boundaries between reasoning and tool groups", () => {
    const items = groupTurnItems([
      note("a1", "I’ll inspect the config first."),
      thought("r1"),
      read("t1"),
      note("a2", "The config is healthy. I’m checking the build next."),
      thought("r2"),
      shell("t2"),
    ]);

    expect(items).toMatchObject([
      { type: "block", block: { id: "a1" } },
      { type: "activity", blocks: [{ id: "r1" }, { id: "t1" }] },
      { type: "block", block: { id: "a2" } },
      { type: "activity", blocks: [{ id: "r2" }, { id: "t2" }] },
    ]);
  });

  it("replaces leading reasoning with the first assistant prose", () => {
    const items = groupTurnItems([
      { id: "u", role: "user", text: "Investigate it" },
      thought("r1", "I should inspect the current changes."),
      thought("r2", "I need a structured checklist."),
      note("a1", "I’ll investigate the current changes."),
      read("t1"),
    ]);

    expect(items).toMatchObject([
      { type: "block", block: { id: "u" } },
      { type: "block", block: { id: "a1" } },
      { type: "activity", blocks: [{ id: "t1" }] },
    ]);
  });

  it("identifies leading reasoning while the first prose is pending", () => {
    const thinking = groupTurnItems([
      { id: "u", role: "user", text: "Investigate it" },
      thought("r1"),
      thought("r2"),
    ]);
    expect(initialThinkingIndex(thinking)).toBe(1);

    const toolActivity = groupTurnItems([
      { id: "u", role: "user", text: "Investigate it" },
      thought("r1"),
      read("t1"),
    ]);
    expect(initialThinkingIndex(toolActivity)).toBe(-1);
  });
});

describe("turnCopyText", () => {
  it("joins assistant and plan markdown from the turn", () => {
    expect(
      turnCopyText([
        { id: "u", role: "user", text: "fix it" },
        { id: "a1", role: "assistant", text: "I'll inspect the file." },
        shell("t"),
        { id: "r", role: "reasoning", text: "thinking" },
        {
          id: "tasks",
          role: "tasks",
          text: "[x] inspect\n[~] implement",
          taskList: {
            items: [
              { text: "inspect", status: "completed" },
              { text: "implement", status: "in_progress" },
            ],
          },
        },
        { id: "p", role: "plan", text: "## Plan\n\n- edit App.tsx" },
        { id: "a2", role: "assistant", text: "Done.\n\n```ts\nfixed\n```" },
        { id: "s", role: "system", text: "session error" },
      ]),
    ).toBe(
      "I'll inspect the file.\n\n[x] inspect\n[~] implement\n\n## Plan\n\n- edit App.tsx\n\nDone.\n\n```ts\nfixed\n```",
    );
  });

  it("returns empty when the turn has no readable output", () => {
    expect(
      turnCopyText([
        { id: "u", role: "user", text: "go" },
        shell("t"),
        { id: "a", role: "assistant", text: "  " },
      ]),
    ).toBe("");
  });
});

describe("groupTurns", () => {
  it("keeps habit reports and relayed approvals outside conversation turns", () => {
    const monoHabit = { id: "habit", name: "Morning check", at: 1_000 };
    const turns = groupTurns([
      { id: "user", role: "user", text: "Review" },
      { id: "answer", role: "assistant", text: "Reviewed." },
      { id: "report", role: "assistant", text: "CI failed.", monoHabit },
      { id: "approval", role: "approval", text: "Allow command", monoHabit },
      { id: "next-report", role: "assistant", text: "CI passed.", monoHabit },
      { id: "next-user", role: "user", text: "Thanks" },
    ]);
    expect(turns.map((turn) => turn.map((block) => block.id))).toEqual([
      ["user", "answer"],
      ["report"],
      ["approval"],
      ["next-report"],
      ["next-user"],
    ]);
  });

  it("folds an orchestration turn the app wrote into the turn above", () => {
    const turns = groupTurns([
      { id: "u1", role: "user", text: "Review the changes" },
      { id: "a1", role: "assistant", text: "Delegating." },
      {
        id: "u2",
        role: "user",
        text: "Worker results are ready.",
        internal: true,
      },
      { id: "a2", role: "assistant", text: "All three look right." },
      { id: "u3", role: "user", text: "Ship it" },
      { id: "a3", role: "assistant", text: "Done." },
    ]);
    // One thread: the app's turn neither splits it nor shows up in it.
    expect(turns.map((turn) => turn.map((block) => block.id))).toEqual([
      ["u1", "a1", "a2"],
      ["u3", "a3"],
    ]);
  });
  it("keeps a handoff divider on its own row between providers", () => {
    const turns = groupTurns([
      { id: "u1", role: "user", text: "go" },
      { id: "a1", role: "assistant", text: "working" },
      {
        id: "h1",
        role: "handoff",
        text: "Goal: go",
        handoff: { from: "opencode", to: "opencode", status: "ready" },
      },
      { id: "u2", role: "user", text: "continue" },
    ]);
    expect(turns.map((turn) => turn.map((block) => block.id))).toEqual([
      ["u1", "a1"],
      ["h1"],
      ["u2"],
    ]);
  });

  it("keeps a mid-turn message that arrived before the first answer in that turn", () => {
    const turns = groupTurns([
      { id: "u1", role: "user", text: "oi", startedAt: 1_000 },
      { id: "u2", role: "user", text: "oi", sentAt: 2_000 },
      { id: "r1", role: "reasoning", text: "first" },
      { id: "a1", role: "assistant", text: "first answer" },
      { id: "r2", role: "reasoning", text: "second" },
      { id: "a2", role: "assistant", text: "second answer" },
    ]);
    expect(turns.map((turn) => turn.map((block) => block.id))).toEqual([
      ["u1", "u2", "r1", "a1", "r2", "a2"],
    ]);
  });
});

describe("joinedTurnStart", () => {
  it("times messages sent mid-turn from the turn they joined", () => {
    const turns = groupTurns([
      { id: "u1", role: "user", text: "go", startedAt: 1_000 },
      { id: "a1", role: "assistant", text: "working" },
      { id: "s1", role: "user", text: "also this", sentAt: 5_000 },
      { id: "s2", role: "user", text: "and this", sentAt: 6_000 },
      { id: "a2", role: "assistant", text: "on it" },
    ]);
    expect(turns.map((turn) => turn.map((block) => block.id))).toEqual([
      ["u1", "a1"],
      ["s1", "s2", "a2"],
    ]);
    expect(
      turns.map((turn) => joinedTurnStart(turns, turns.indexOf(turn))),
    ).toEqual([1_000, 1_000]);
  });

  it("does not reach across a handoff or into a turn without a start", () => {
    const handoff = groupTurns([
      { id: "u1", role: "user", text: "go", startedAt: 1_000 },
      { id: "h1", role: "handoff", text: "Goal: go" },
      { id: "s1", role: "user", text: "also", sentAt: 5_000 },
    ]);
    expect(joinedTurnStart(handoff, 2)).toBeUndefined();
    const plain = groupTurns([
      { id: "u1", role: "user", text: "old turn" },
      { id: "s1", role: "user", text: "also", sentAt: 5_000 },
    ]);
    expect(joinedTurnStart(plain, 1)).toBeUndefined();
  });
});
