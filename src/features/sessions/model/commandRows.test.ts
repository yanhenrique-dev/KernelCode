import { describe, expect, it } from "vitest";
import type { BackgroundShell } from "./backgroundShells";
import {
  commandRows,
  countCommandRows,
  filterCommandRows,
} from "./commandRows";
import type { ShellHistoryEntry } from "./shellHistory";

function shell(
  id: string,
  command: string,
  status: BackgroundShell["status"],
  exit?: number,
): BackgroundShell {
  return { id, command, status, exit, startedAt: 1_000 };
}

function entry(
  id: string,
  command: string,
  status: string,
  output?: string,
): ShellHistoryEntry {
  return { id, command, status, output };
}

describe("commandRows", () => {
  it("shows one row when the service lists the same running command twice", () => {
    const rows = commandRows(
      [
        { id: "a", command: "pnpm build", status: "running", startedAt: 2_000 },
        { id: "b", command: "pnpm build", status: "running", startedAt: 2_000 },
      ],
      [],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].key).toBe("a");
  });

  it("keeps a finished run beside a running one of the same command", () => {
    const rows = commandRows(
      [
        { id: "a", command: "pnpm build", status: "running", startedAt: 2_000 },
        { id: "b", command: "pnpm build", status: "exited", startedAt: 1_000, exit: 0 },
      ],
      [],
    );
    expect(rows.map((row) => row.state)).toEqual(["running", "done"]);
  });

  it("keeps the live row when the transcript has the same command", () => {
    const rows = commandRows(
      [shell("s1", "pnpm test", "running")],
      [entry("c1", "pnpm test", "completed", "ok")],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].source).toBe("live");
    expect(rows[0].state).toBe("running");
    expect(rows[0].output).toBe("ok");
    expect(rows[0].callId).toBe("c1");
  });

  it("adds transcript commands the service no longer lists", () => {
    const rows = commandRows(
      [shell("s1", "pnpm test", "running")],
      [entry("c1", "pnpm lint", "completed", "clean")],
    );
    expect(rows.map((row) => row.command)).toEqual([
      "pnpm test",
      "pnpm lint",
    ]);
    expect(rows[1].state).toBe("done");
    expect(rows[1].callId).toBe("c1");
  });

  it("keeps both runs of a command the transcript saw twice", () => {
    const rows = commandRows(
      [],
      [
        entry("c1", "pnpm test", "completed", "first"),
        entry("c2", "pnpm test", "completed", "second"),
      ],
    );
    expect(rows.map((row) => row.key)).toEqual(["c1", "c2"]);
  });

  it("keeps the older runs when a command is running again", () => {
    const rows = commandRows(
      [shell("s1", "pnpm test", "running")],
      [
        entry("c2", "pnpm test", "completed", "newest"),
        entry("c1", "pnpm test", "completed", "oldest"),
      ],
    );
    expect(rows.map((row) => row.key)).toEqual(["s1", "c1"]);
    expect(rows[0].output).toBe("newest");
    expect(rows[0].callId).toBe("c2");
    expect(rows[1].source).toBe("history");
  });

  it("drops live commands this session never ran", () => {
    const rows = commandRows(
      [shell("s1", "make", "running"), shell("s2", "pnpm test", "running")],
      [entry("c1", "pnpm test", "running")],
      new Set(["pnpm test"]),
    );
    expect(rows.map((row) => row.key)).toEqual(["s2"]);
  });

  it("maps exits and history statuses to the panel states", () => {
    const rows = commandRows(
      [
        shell("ok", "a", "exited", 0),
        shell("bad", "b", "exited", 2),
        shell("killed", "c", "killed"),
      ],
      [
        entry("c1", "d", "completed"),
        entry("c2", "e", "error"),
        entry("c3", "f", "running"),
      ],
    );
    expect(rows.map((row) => row.state)).toEqual([
      "done",
      "failed",
      "failed",
      "done",
      "failed",
      "running",
    ]);
  });
});

describe("filterCommandRows", () => {
  const rows = commandRows(
    [shell("s1", "pnpm test", "running")],
    [
      entry("c1", "pnpm lint", "completed", "no problems"),
      entry("c2", "rg shellHistory", "error", "not found"),
    ],
  );

  it("filters by state", () => {
    expect(filterCommandRows(rows, "running", "")).toHaveLength(1);
    expect(filterCommandRows(rows, "failed", "")).toHaveLength(1);
    expect(filterCommandRows(rows, "done", "")).toHaveLength(1);
    expect(filterCommandRows(rows, "all", "")).toHaveLength(3);
  });

  it("matches the command and the output", () => {
    expect(filterCommandRows(rows, "all", "lint")).toHaveLength(1);
    expect(filterCommandRows(rows, "all", "NOT FOUND")).toHaveLength(1);
    expect(filterCommandRows(rows, "all", "nothing")).toHaveLength(0);
  });

  it("counts every state", () => {
    expect(countCommandRows(rows)).toEqual({
      all: 3,
      running: 1,
      failed: 1,
      done: 1,
    });
  });
});
