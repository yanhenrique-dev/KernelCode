import { describe, expect, it } from "vitest";
import {
  isShellRunning,
  nextShellTasks,
  shellSucceeded,
  shellsToFinalize,
  type BackgroundShell,
} from "./backgroundShells";

const shell = (
  id: string,
  status: BackgroundShell["status"],
  startedAt: number,
  exit?: number,
): BackgroundShell => ({
  id,
  status,
  command: `run ${id}`,
  startedAt,
  ...(exit !== undefined ? { exit } : {}),
});

describe("background shells", () => {
  it("keeps a finished command and puts running ones first", () => {
    const previous = [shell("a", "exited", 1, 0)];
    const next = nextShellTasks(previous, [shell("b", "running", 2)]);

    expect(next.map((task) => [task.id, task.status])).toEqual([
      ["b", "running"],
      ["a", "exited"],
    ]);
  });

  it("keeps the old array when a poll changed nothing", () => {
    const previous = nextShellTasks(
      [],
      [shell("a", "running", 1), shell("b", "exited", 2, 0)],
    );
    // A fresh fetch returns new objects with the same facts.
    const next = nextShellTasks(previous, [shell("a", "running", 1)]);
    expect(next).toBe(previous);
  });

  it("returns a new array as soon as a status changes", () => {
    const previous = nextShellTasks([], [shell("a", "running", 1)]);
    const next = nextShellTasks(previous, [shell("a", "exited", 1, 0)]);
    expect(next).not.toBe(previous);
    expect(next[0]?.status).toBe("exited");
  });

  it("updates a command that is still in both lists", () => {
    const previous = [shell("a", "running", 1)];
    const next = nextShellTasks(previous, [shell("b", "running", 2)]);

    expect(next).toHaveLength(2);
    expect(next[0]?.id).toBe("b");
  });

  it("asks to finalize only commands that left the running list", () => {
    const previous = [
      shell("a", "running", 1),
      shell("b", "running", 2),
      shell("c", "exited", 3, 1),
    ];

    expect(shellsToFinalize(previous, [shell("a", "running", 1)])).toEqual([
      "b",
    ]);
  });

  it("reads success only from a clean exit", () => {
    expect(shellSucceeded(shell("a", "exited", 1, 0))).toBe(true);
    expect(shellSucceeded(shell("a", "exited", 1, 2))).toBe(false);
    expect(shellSucceeded(shell("a", "killed", 1))).toBe(false);
    expect(isShellRunning(shell("a", "running", 1))).toBe(true);
  });
});
