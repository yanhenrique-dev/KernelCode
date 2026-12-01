import { beforeEach, describe, expect, it } from "vitest";
import {
  MAX_BUFFERED,
  clearChildEventState,
  dispatchChildExit,
  dispatchChildSse,
  dispatchChildSseEnd,
  dispatchChildStderr,
  dispatchChildStdout,
  exitHandlers,
  lineBuffer,
  livePid,
  ownedChildren,
  ownedSse,
  pendingExit,
  pushBounded,
  sseBuffer,
  watchChild,
  watchSse,
} from "./childEvents";

beforeEach(() => {
  clearChildEventState();
});

describe("bounded child buffering", () => {
  it("keeps only the newest lines", () => {
    const buffer = new Map<string, string[]>();
    for (let index = 0; index < MAX_BUFFERED + 2; index += 1) {
      pushBounded(buffer, "s", String(index));
    }
    expect(buffer.get("s")).toHaveLength(MAX_BUFFERED);
    expect(buffer.get("s")?.[0]).toBe("2");
    expect(buffer.get("s")?.at(-1)).toBe(String(MAX_BUFFERED + 1));
  });
});

describe("child watchers", () => {
  it("flushes buffered stdout before live lines", () => {
    ownedChildren.add("s");
    pushBounded(lineBuffer, "s", "queued-1");
    pushBounded(lineBuffer, "s", "queued-2");
    const lines: string[] = [];

    watchChild("s", (line) => lines.push(line), () => undefined);
    dispatchChildStdout({ sessionId: "s", line: "live" });

    expect(lines).toEqual(["queued-1", "queued-2", "live"]);
    expect(lineBuffer.has("s")).toBe(false);
  });

  it("replaces and then drops the stderr handler on re-watch", () => {
    const first: string[] = [];
    const second: string[] = [];
    watchChild("s", () => undefined, () => undefined, (line) =>
      first.push(line),
    );
    dispatchChildStderr({ sessionId: "s", line: "one" });

    watchChild("s", () => undefined, () => undefined, (line) =>
      second.push(line),
    );
    dispatchChildStderr({ sessionId: "s", line: "two" });

    watchChild("s", () => undefined, () => undefined);
    dispatchChildStderr({ sessionId: "s", line: "three" });

    expect(first).toEqual(["one"]);
    expect(second).toEqual(["two"]);
  });

  it("flushes buffered SSE data and lets a new watcher reset the end callback", () => {
    ownedSse.add("s");
    pushBounded(sseBuffer, "s", "queued");
    const data: string[] = [];
    const ends: Array<{ error?: string; dropped?: number } | undefined> = [];

    watchSse(
      "s",
      (item) => data.push(item),
      (context) => ends.push(context),
    );
    dispatchChildSse({ sessionId: "s", events: ["one", "two"] });
    dispatchChildSseEnd({ sessionId: "s", error: "boom", dropped: 2 });

    watchSse("s", (item) => data.push(item));
    dispatchChildSseEnd({ sessionId: "s", error: "ignored" });

    expect(data).toEqual(["queued", "one", "two"]);
    expect(ends).toEqual([{ error: "boom", dropped: 2 }]);
  });
});

describe("child exit ownership", () => {
  it("reports an exit for the current pid and forgets it", () => {
    const codes: Array<number | null> = [];
    watchChild("s", () => undefined, (code) => codes.push(code));
    livePid.set("s", 10);

    dispatchChildExit({ sessionId: "s", code: 0, pid: 10 });

    expect(codes).toEqual([0]);
    expect(livePid.has("s")).toBe(false);
  });

  it("holds an early exit until the spawn reports its pid", () => {
    const codes: Array<number | null> = [];
    watchChild("s", () => undefined, (code) => codes.push(code));

    dispatchChildExit({ sessionId: "s", code: 1, pid: 20 });
    dispatchChildExit({ sessionId: "s", code: 2, pid: 21 });
    dispatchChildExit({ sessionId: "s", code: 3, pid: 22 });
    dispatchChildExit({ sessionId: "s", code: 4, pid: 23 });
    dispatchChildExit({ sessionId: "s", code: 5, pid: 24 });
    dispatchChildExit({ sessionId: "s", code: 6, pid: 25 });
    dispatchChildExit({ sessionId: "s", code: 7, pid: 26 });
    dispatchChildExit({ sessionId: "s", code: 8, pid: 27 });
    dispatchChildExit({ sessionId: "s", code: 9, pid: 28 });
    dispatchChildExit({ sessionId: "s", code: 10, pid: 29 });

    expect(pendingExit.get("s")?.map((exit) => exit.pid)).toEqual([
      22, 23, 24, 25, 26, 27, 28, 29,
    ]);
    expect(codes).toEqual([]);
  });

  it("ignores an exit for a different live pid", () => {
    const codes: Array<number | null> = [];
    watchChild("s", () => undefined, (code) => codes.push(code));
    livePid.set("s", 10);

    dispatchChildExit({ sessionId: "s", code: 1, pid: 11 });

    expect(codes).toEqual([]);
    expect(pendingExit.has("s")).toBe(false);
  });

  it("drops unowned exits when no watcher is attached", () => {
    dispatchChildExit({ sessionId: "s", code: 1, pid: 10 });
    expect(pendingExit.has("s")).toBe(false);
    expect(exitHandlers.has("s")).toBe(false);
  });
});

describe("child state reset", () => {
  it("clears watchers, queues and owned ids together", () => {
    ownedChildren.add("s");
    ownedSse.add("s");
    livePid.set("s", 10);
    pendingExit.set("s", [{ code: 0, pid: 10 }]);
    watchChild("s", () => undefined, () => undefined);
    watchSse("s", () => undefined);
    pushBounded(lineBuffer, "s", "line");
    pushBounded(sseBuffer, "s", "event");

    clearChildEventState();

    expect(ownedChildren.size).toBe(0);
    expect(ownedSse.size).toBe(0);
    expect(livePid.size).toBe(0);
    expect(pendingExit.size).toBe(0);
    expect(lineBuffer.size).toBe(0);
    expect(sseBuffer.size).toBe(0);
    expect(exitHandlers.size).toBe(0);
  });
});
