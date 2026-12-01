import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TAURI_EVENTS } from "../../../shared/lib/tauriEvents";

const mocks = vi.hoisted(() => {
  const listeners = new Map<
    string,
    (event: { payload: unknown }) => void
  >();
  const unlisten = vi.fn();
  const listen = vi.fn(
    async (event: string, handler: (event: { payload: unknown }) => void) => {
      listeners.set(event, handler);
      return unlisten;
    },
  );
  return { listeners, listen, unlisten };
});

vi.mock("../../../platform/tauri/events", () => ({
  listen: mocks.listen,
}));

import {
  acquireHarnessBridge,
  disposeHarnessBridge,
  startHarnessBridge,
} from "./childBridge";
import {
  clearChildEventState,
  livePid,
  watchChild,
  watchSse,
} from "./childEvents";

const EVENTS = [
  TAURI_EVENTS.HARNESS_STDOUT,
  TAURI_EVENTS.HARNESS_STDERR,
  TAURI_EVENTS.HARNESS_EXIT,
  TAURI_EVENTS.HARNESS_SSE,
  TAURI_EVENTS.HARNESS_SSE_END,
];

async function settle() {
  await Promise.resolve();
  await Promise.resolve();
}

async function runTeardownTimer() {
  await vi.runAllTimersAsync();
  await settle();
}

beforeEach(() => {
  vi.useFakeTimers();
  clearChildEventState();
  mocks.listen.mockClear();
  mocks.unlisten.mockClear();
  mocks.listeners.clear();
});

afterEach(() => {
  disposeHarnessBridge();
  vi.useRealTimers();
});

describe("harness bridge lifecycle", () => {
  it("installs one listener per event and releases once", async () => {
    const release = startHarnessBridge();
    await settle();

    expect(mocks.listen.mock.calls.map(([event]) => event)).toEqual(EVENTS);

    release();
    release();
    await runTeardownTimer();

    expect(mocks.unlisten).toHaveBeenCalledTimes(EVENTS.length);
  });

  it("keeps the bridge alive while another consumer holds it", async () => {
    const first = startHarnessBridge();
    const second = startHarnessBridge();
    await settle();

    first();
    await runTeardownTimer();
    expect(mocks.unlisten).not.toHaveBeenCalled();

    second();
    await runTeardownTimer();
    expect(mocks.unlisten).toHaveBeenCalledTimes(EVENTS.length);
  });

  it("routes native events to the active watchers", async () => {
    const lines: string[] = [];
    const stderr: string[] = [];
    const exits: Array<number | null> = [];
    const sse: string[] = [];
    watchChild(
      "s",
      (line) => lines.push(line),
      (code) => exits.push(code),
      (line) => stderr.push(line),
    );
    watchSse("s", (data) => sse.push(data));
    livePid.set("s", 10);

    startHarnessBridge();
    await settle();

    mocks.listeners.get(EVENTS[0])!({
      payload: { sessionId: "s", lines: ["one", "two"] },
    });
    mocks.listeners.get(EVENTS[1])!({
      payload: { sessionId: "s", line: "warning" },
    });
    mocks.listeners.get(EVENTS[3])!({
      payload: { sessionId: "s", events: ["a", "b"] },
    });
    mocks.listeners.get(EVENTS[2])!({
      payload: { sessionId: "s", code: 0, pid: 10 },
    });

    expect(lines).toEqual(["one", "two"]);
    expect(stderr).toEqual(["warning"]);
    expect(sse).toEqual(["a", "b"]);
    expect(exits).toEqual([0]);
    expect(livePid.has("s")).toBe(false);
  });

  it("acquires only after installation and releases on failure", async () => {
    const release = await acquireHarnessBridge();
    expect(typeof release).toBe("function");
    release();
    await runTeardownTimer();

    mocks.listen.mockRejectedValueOnce(new Error("listener failed"));
    await expect(acquireHarnessBridge()).rejects.toThrow("listener failed");
    await runTeardownTimer();
  });
});
