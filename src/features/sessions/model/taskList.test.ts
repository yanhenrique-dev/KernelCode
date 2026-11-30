import { describe, expect, it } from "vitest";
import {
  isTaskListToolName,
  latestTaskList,
  legacyTaskListFromText,
  normalizeTaskListStatus,
  taskListFromToolInput,
  taskListNeedsDock,
  taskListPendingCount,
  taskListProgressLabel,
  taskListText,
} from "./taskList";

describe("taskListPendingCount", () => {
  it("counts open and in-progress items only", () => {
    const items = [
      { id: "a", text: "Done", status: "completed" as const },
      { id: "b", text: "Open", status: "pending" as const },
      { id: "c", text: "Now", status: "in_progress" as const },
      { id: "d", text: "Dropped", status: "cancelled" as const },
    ];
    expect(taskListPendingCount(items)).toBe(2);
    expect(taskListPendingCount([])).toBe(0);
  });
});

describe("latestTaskList", () => {
  it("returns the last task block in the transcript", () => {
    const items = [
      { id: "a", text: "Inspect", status: "in_progress" as const },
    ];
    expect(
      latestTaskList([
        { id: "tasks-1", role: "tasks", text: "", taskList: { items } },
        { id: "text", role: "assistant", text: "Working" },
      ]),
    ).toEqual({ blockId: "tasks-1", items });
  });

  it("falls back to a legacy plan task list", () => {
    expect(
      latestTaskList([
        { id: "plan", role: "plan", text: "[x] Inspect\n[~] Implement" },
      ]),
    ).toMatchObject({ blockId: "plan" });
  });

  it("ignores taskless blocks", () => {
    expect(latestTaskList([{ id: "text", role: "assistant", text: "Hi" }])).toBeNull();
  });
});

describe("task lists", () => {
  it("normalizes provider status spellings", () => {
    expect(normalizeTaskListStatus("inProgress")).toBe("in_progress");
    expect(normalizeTaskListStatus("in_progress")).toBe("in_progress");
    expect(normalizeTaskListStatus("done")).toBe("completed");
    expect(normalizeTaskListStatus("skipped")).toBe("cancelled");
    expect(normalizeTaskListStatus("unknown")).toBe("pending");
  });

  it("normalizes todo-write tools from different harnesses", () => {
    expect(isTaskListToolName("TodoWrite")).toBe(true);
    expect(isTaskListToolName("update_todos")).toBe(true);
    expect(isTaskListToolName("edit")).toBe(false);
    expect(
      taskListFromToolInput("todowrite", {
        todos: [
          { id: "inspect", content: "Inspect", status: "completed" },
          { id: 2, activeForm: "Implementing", status: "inProgress" },
          { text: "Verify", status: "pending" },
        ],
      }),
    ).toEqual([
      { id: "inspect", text: "Inspect", status: "completed" },
      { id: "2", text: "Implementing", status: "in_progress" },
      { text: "Verify", status: "pending" },
    ]);
    expect(taskListFromToolInput("edit", { todos: [] })).toBeNull();
  });

  it("keeps a searchable text representation and reads legacy snapshots", () => {
    const items = [
      { text: "Inspect", status: "completed" as const },
      { text: "Implement", status: "in_progress" as const },
      { text: "Verify", status: "pending" as const },
    ];
    const text = taskListText(items);
    expect(text).toBe("[x] Inspect\n[~] Implement\n[ ] Verify");
    expect(legacyTaskListFromText(text)).toEqual(items);
    expect(legacyTaskListFromText("## Plan\n\n- Implement it")).toBeNull();
  });

  it("summarizes progress without counting cancelled tasks", () => {
    expect(
      taskListProgressLabel([
        { text: "One", status: "completed" },
        { text: "Two", status: "cancelled" },
      ]),
    ).toBe("Complete");
    expect(
      taskListProgressLabel([
        { text: "One", status: "completed" },
        { text: "Two", status: "pending" },
      ]),
    ).toBe("1 of 2");
  });
});

describe("taskListNeedsDock", () => {
  const pending = [
    { text: "One", status: "pending" as const },
    { text: "Two", status: "in_progress" as const },
    { text: "Three", status: "completed" as const },
  ];

  it("keeps the reminder only while the turn runs", () => {
    expect(taskListNeedsDock(pending, true)).toBe(true);
    // Idle: the list is history, and a harness change or a finished turn must
    // not keep pinning it above the composer.
    expect(taskListNeedsDock(pending, false)).toBe(false);
  });

  it("drops the reminder once nothing is left to do", () => {
    expect(
      taskListNeedsDock(
        [
          { text: "One", status: "completed" },
          { text: "Two", status: "cancelled" },
        ],
        true,
      ),
    ).toBe(false);
  });
});
