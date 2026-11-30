import { describe, expect, it, vi } from "vitest";
import type { MessageDelivery } from "../../monos/model/monoMessaging";
import type { Translate } from "../../../shared/lib/locale";
import type { Block, MonoSpawnedSession } from "./session";
import type { TurnItem } from "./transcriptActivity";
import {
  backgroundLabel,
  justSent,
  lastUserBlockId,
  launchAnchors,
  monoTurnUserBlock,
  stacksAfterReaction,
  sumDurations,
  turnDuration,
  turnItemKey,
  turnUserBlock,
  userTurnCount,
} from "./transcriptTurns";

function block(id: string, overrides: Partial<Block> = {}): Block {
  return { id, role: "user", text: id, ...overrides };
}

function launch(sessionId: string): MonoSpawnedSession {
  return {
    sessionId,
    cwd: "/tmp/project",
    title: sessionId,
    harness: "opencode",
    model: "test-model",
  };
}

describe("transcript turn facts", () => {
  it("finds the last visible user block, or any user block when managed", () => {
    const visible = block("visible");
    const internal = block("internal", { internal: true });
    const blocks = [visible, internal];

    expect(turnUserBlock(blocks)).toBe(visible);
    expect(turnUserBlock(blocks, true)).toBe(internal);
    expect(lastUserBlockId(blocks)).toBe("visible");
    expect(lastUserBlockId(blocks, true)).toBe("internal");
    expect(turnUserBlock([block("tool", { role: "tool" })])).toBeUndefined();
  });

  it("counts only visible user turns unless the transcript is managed", () => {
    const blocks = [
      block("one"),
      block("two"),
      block("internal", { internal: true }),
      block("tool", { role: "tool" }),
    ];

    expect(userTurnCount(blocks)).toBe(2);
    expect(userTurnCount(blocks, true)).toBe(3);
  });

  it("sums the durations stamped on user blocks", () => {
    const blocks = [
      block("one", { durationMs: 120 }),
      block("reply", { role: "assistant", durationMs: 9_000 }),
      block("two", { durationMs: 80 }),
    ];

    expect(turnDuration(blocks)).toBe(200);
    expect(turnDuration([block("none")])).toBeUndefined();
  });

  it("sums known durations and ignores missing ones", () => {
    expect(sumDurations([100, undefined, 50])).toBe(150);
    expect(sumDurations([undefined, undefined])).toBeUndefined();
    expect(sumDurations([])).toBeUndefined();
  });

  it("prefers the last undelivered Mono prompt", () => {
    const first = block("first", { startedAt: 1 });
    const second = block("second", { startedAt: 2 });
    const deliveries = new Map<string, MessageDelivery>([
      ["second", { status: "pending" }],
    ]);

    expect(monoTurnUserBlock([first, second], deliveries)).toBe(first);
    expect(monoTurnUserBlock([first, second])).toBe(second);
  });

  it("falls back to the first prompt when no started prompt is undelivered", () => {
    const first = block("first");

    expect(monoTurnUserBlock([first, block("tool", { role: "tool" })])).toBe(
      first,
    );
  });

  it("stacks a reaction turn into the next visible prompt", () => {
    const reaction = block("reaction", {
      startedAt: 1_000,
      monoReaction: "👍",
    });
    const next = block("next", { startedAt: 2_000 });

    expect(stacksAfterReaction([reaction], [next], false)).toBe(true);
    expect(stacksAfterReaction([block("plain")], [next], false)).toBe(false);
    expect(
      stacksAfterReaction(
        [reaction],
        [block("hidden", { internal: true })],
        false,
      ),
    ).toBe(false);
    expect(
      stacksAfterReaction(
        [reaction],
        [block("habit", { monoHabit: { id: "h", name: "Habit", at: 2_000 } })],
        false,
      ),
    ).toBe(false);
    expect(stacksAfterReaction([reaction], undefined, false)).toBe(false);
  });

  it("does not stack across a new day when separators are on", () => {
    const reaction = block("reaction", {
      startedAt: 1_000,
      monoReaction: "👍",
    });
    const next = block("next", { startedAt: 2 * 60 * 60 * 1000 });

    expect(stacksAfterReaction([reaction], [next], true)).toBe(false);
    expect(stacksAfterReaction([reaction], [next], false)).toBe(true);
  });

  it("treats a prompt sent inside the rise window as just sent", () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(10_000);
      expect(justSent(block("fresh", { sentAt: 9_000 }))).toBe(true);
      expect(justSent(block("old", { sentAt: 8_000 }))).toBe(false);
      expect(justSent(block("started", { startedAt: 9_500 }))).toBe(true);
      expect(justSent(undefined)).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("labels background work for one task and for many", () => {
    const t: Translate = (key, vars) =>
      vars ? `${key}:${String(vars.count)}` : key;

    expect(backgroundLabel(["tests"], t)).toBe("transcript.background_label");
    expect(backgroundLabel(["tests", "lint"], t)).toBe(
      "transcript.background_tasks:2",
    );
  });

  it("keys block and grouped items by their stable first block", () => {
    expect(turnItemKey({ type: "block", block: block("one") })).toBe("one");
    expect(
      turnItemKey({
        type: "activity",
        blocks: [block("two"), block("three")],
      }),
    ).toBe("two");
  });

  it("anchors a launch after the first reply that follows its receipt", () => {
    const launched = launch("app-1");
    const receipt = block("receipt", {
      role: "tool",
      monoSpawnedSessions: [launched],
    });
    const items: TurnItem[] = [
      { type: "block", block: block("prompt") },
      { type: "block", block: receipt },
      { type: "block", block: block("reply", { role: "assistant" }) },
    ];

    const { afterItem, atEnd } = launchAnchors(items, [launched]);

    expect(atEnd).toEqual([]);
    expect(afterItem.get(2)).toEqual([launched]);
  });

  it("puts a launch with no later reply at the end", () => {
    const launched = launch("app-1");
    const items: TurnItem[] = [
      { type: "block", block: block("prompt") },
      {
        type: "block",
        block: block("receipt", {
          role: "tool",
          monoSpawnedSessions: [launched],
        }),
      },
    ];

    const { afterItem, atEnd } = launchAnchors(items, [launched]);

    expect(afterItem.size).toBe(0);
    expect(atEnd).toEqual([launched]);
    expect(launchAnchors([], [])).toEqual({
      afterItem: new Map(),
      atEnd: [],
    });
  });
});
