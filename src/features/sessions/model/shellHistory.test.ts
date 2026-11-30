import { describe, expect, it } from "vitest";
import {
  shellHistoryFromMessages,
  shellHistoryRunning,
  shellHistorySucceeded,
  type ShellHistoryEntry,
} from "./shellHistory";

const message = (
  id: string,
  createdAt: number,
  parts: unknown[],
): { info: Record<string, unknown>; parts: unknown[] } => ({
  info: { id, time: { created: createdAt } },
  parts,
});

const shellPart = (id: string, command: string, status = "completed") => ({
  type: "tool",
  id,
  callID: id,
  tool: "shell",
  state: {
    status,
    input: { command },
    content: [{ type: "text", text: `output of ${command}` }],
  },
});

describe("shellHistoryFromMessages", () => {
  it("keeps shell commands newest first", () => {
    const history = shellHistoryFromMessages([
      message("m1", 10, [shellPart("a", "pnpm test")]),
      message("m2", 20, [shellPart("b", "pnpm build")]),
    ]);

    expect(history.map((entry) => entry.command)).toEqual([
      "pnpm build",
      "pnpm test",
    ]);
  });

  it("ignores non-shell tools and commands without text", () => {
    const history = shellHistoryFromMessages([
      message("m1", 10, [
        { type: "tool", id: "read", tool: "read", state: { input: {} } },
        { ...shellPart("empty", "   ") },
        shellPart("ok", "git status"),
      ]),
    ]);

    expect(history.map((entry) => entry.command)).toEqual(["git status"]);
  });

  it("reads the command from the normalized tool state", () => {
    const [entry] = shellHistoryFromMessages([
      message("m1", 10, [shellPart("a", "cargo clippy", "failed")]),
    ]);

    expect(entry).toMatchObject({
      id: "a",
      command: "cargo clippy",
      status: "failed",
      output: "output of cargo clippy",
      at: 10,
    });
  });

  it("keeps the output across two copies of one call", () => {
    const bare = (id: string, command: string) => ({
      type: "tool",
      id,
      callID: id,
      tool: "shell",
      state: { status: "completed", input: { command } },
    });
    const history = shellHistoryFromMessages([
      message("m1", 10, [shellPart("a", "pnpm test")]),
      message("m2", 10, [bare("a", "pnpm test")]),
    ]);

    expect(history).toHaveLength(1);
    expect(history[0]?.output).toBe("output of pnpm test");
  });

  it("keeps a run once when the same call arrives twice", () => {
    const history = shellHistoryFromMessages([
      message("m1", 10, [shellPart("a", "pnpm test"), shellPart("a", "pnpm test")]),
      message("m2", 20, [shellPart("a", "pnpm test")]),
    ]);

    expect(history.map((entry) => entry.command)).toEqual(["pnpm test"]);
  });

  it("collapses the same run recorded under two ids", () => {
    const history = shellHistoryFromMessages([
      message("m1", 10, [shellPart("a", "pnpm test"), shellPart("b", "pnpm test")]),
    ]);

    expect(history).toHaveLength(1);
  });

  it("keeps two real runs of the same command apart", () => {
    const history = shellHistoryFromMessages([
      message("m1", 10, [shellPart("a", "pnpm test")]),
      message("m2", 20, [shellPart("b", "pnpm test")]),
    ]);

    expect(history.map((entry) => entry.id)).toEqual(["b", "a"]);
  });

  it("keeps the end of a long output", () => {
    const long = "x".repeat(9_000) + "last line";
    const [entry] = shellHistoryFromMessages([
      message("m1", 10, [
        {
          ...shellPart("a", "make"),
          state: {
            status: "completed",
            input: { command: "make" },
            output: long,
          },
        },
      ]),
    ]);

    expect(entry?.output?.endsWith("last line")).toBe(true);
  });

  it("stops at the limit", () => {
    const parts = Array.from({ length: 5 }, (_, index) =>
      shellPart(`c${index}`, `command ${index}`),
    );
    const history = shellHistoryFromMessages([message("m1", 10, parts)], 3);

    expect(history.map((entry) => entry.command)).toEqual([
      "command 4",
      "command 3",
      "command 2",
    ]);
  });
});

describe("history status helpers", () => {
  const entry = (status: string): ShellHistoryEntry => ({
    id: "a",
    command: "cmd",
    status,
  });

  it("marks completed and succeeded as done", () => {
    expect(shellHistorySucceeded(entry("completed"))).toBe(true);
    expect(shellHistorySucceeded(entry("failed"))).toBe(false);
  });

  it("recognizes the running spellings", () => {
    expect(shellHistoryRunning(entry("in_progress"))).toBe(true);
    expect(shellHistoryRunning(entry("running"))).toBe(true);
    expect(shellHistoryRunning(entry("completed"))).toBe(false);
  });
});
