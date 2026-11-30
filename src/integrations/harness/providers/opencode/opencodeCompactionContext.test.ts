import { describe, expect, it, vi } from "vitest";
import { emitPostCompactionContext } from "./opencodeCompactionContext";
import type { HarnessEvent } from "../../core/types";
import type { OpenCodeMessage } from "./opencodeClient";

type ContextEvent = Extract<HarnessEvent, { type: "context" }>;

function message(
  info: Record<string, unknown>,
  parts: unknown[] = [],
): OpenCodeMessage {
  return { info, parts };
}

function assistantWithPrompt(prompt: number): OpenCodeMessage {
  return message({
    id: "msg_first",
    type: "assistant",
    role: "assistant",
    tokens: { input: prompt, output: 10 },
  });
}

function completedCompaction(recent?: string): OpenCodeMessage {
  return message({
    id: "msg_compaction",
    type: "compaction",
    status: "completed",
    metadata: {
      keepID: "msg_kept",
      ...(recent !== undefined ? { recent } : {}),
    },
  });
}

function contextsOf(events: HarnessEvent[]): ContextEvent[] {
  return events.filter(
    (event): event is ContextEvent => event.type === "context",
  );
}

describe("emitPostCompactionContext", () => {
  it("clamps the published level to the model context window", async () => {
    const events: HarnessEvent[] = [];
    const live = {
      client: {
        getMessages: vi.fn().mockResolvedValue([] as OpenCodeMessage[]),
      },
      openCodeSessionId: "session",
      contextEpoch: 0,
      onEvent: (event: HarnessEvent) => events.push(event),
    };

    await emitPostCompactionContext(live, { tokens: { output: 9_000 } }, 1_000);

    const context = contextsOf(events);
    expect(context.length).toBeGreaterThan(0);
    for (const event of context) {
      expect(event.used).toBeLessThanOrEqual(1_000);
      expect(event.window).toBe(1_000);
    }
  });

  it("does not treat a pre-compaction prompt as rebuilt-context overhead", async () => {
    // The first assistant in the durable history predates the compaction; its
    // measured prompt is the conversation that was just replaced. Using it as
    // the fixed overhead pins the meter to the old level instead of the
    // summary plus kept tail.
    const events: HarnessEvent[] = [];
    const live = {
      client: {
        getMessages: vi.fn().mockResolvedValue([
          assistantWithPrompt(7_500),
          completedCompaction("k".repeat(400)),
        ] as OpenCodeMessage[]),
      },
      openCodeSessionId: "session",
      lastContextUsed: 8_000,
      contextEpoch: 0,
      onEvent: (event: HarnessEvent) => events.push(event),
    };

    await emitPostCompactionContext(
      live,
      { tokens: { output: 500 } },
      32_000,
    );

    expect(contextsOf(events).map((event) => event.used)).toEqual([500, 600]);
  });

  it("publishes the summary lower bound before the history request settles", async () => {
    const events: HarnessEvent[] = [];
    let resolveMessages: (value: OpenCodeMessage[]) => void = () => undefined;
    const pending = new Promise<OpenCodeMessage[]>((resolve) => {
      resolveMessages = resolve;
    });
    const live = {
      client: { getMessages: vi.fn(() => pending) },
      openCodeSessionId: "session",
      contextEpoch: 0,
      onEvent: (event: HarnessEvent) => events.push(event),
    };

    const done = emitPostCompactionContext(
      live,
      { tokens: { output: 900 } },
      undefined,
    );
    expect(contextsOf(events).map((event) => event.used)).toEqual([900]);
    resolveMessages([completedCompaction("abcd")]);
    await done;

    expect(contextsOf(events).map((event) => event.used)).toEqual([900, 901]);
  });

  it("does not replace a reading taken while the history was in flight", async () => {
    const events: HarnessEvent[] = [];
    let resolveMessages: (value: OpenCodeMessage[]) => void = () => undefined;
    const pending = new Promise<OpenCodeMessage[]>((resolve) => {
      resolveMessages = resolve;
    });
    const live = {
      client: { getMessages: vi.fn(() => pending) },
      openCodeSessionId: "session",
      contextEpoch: 0,
      onEvent: (event: HarnessEvent) => events.push(event),
    };

    const done = emitPostCompactionContext(
      live,
      { tokens: { output: 900 } },
      undefined,
    );
    live.contextEpoch = 1;
    resolveMessages([completedCompaction("abcd")]);
    await done;

    expect(contextsOf(events).map((event) => event.used)).toEqual([900]);
  });

  it("ignores a compaction frame from another session", async () => {
    const events: HarnessEvent[] = [];
    const live = {
      client: { getMessages: vi.fn().mockResolvedValue([] as OpenCodeMessage[]) },
      openCodeSessionId: "session",
      contextEpoch: 0,
      onEvent: (event: HarnessEvent) => events.push(event),
    };

    await emitPostCompactionContext(
      live,
      { sessionID: "other-session", tokens: { output: 900 } },
      undefined,
    );

    expect(events).toEqual([]);
    expect(live.client.getMessages).not.toHaveBeenCalled();
  });

  it("never publishes a level at or above the one compaction replaced", async () => {
    const events: HarnessEvent[] = [];
    const live = {
      client: {
        getMessages: vi
          .fn()
          .mockResolvedValue([completedCompaction("a".repeat(400))]),
      },
      openCodeSessionId: "session",
      lastContextUsed: 100,
      contextEpoch: 0,
      onEvent: (event: HarnessEvent) => events.push(event),
    };

    await emitPostCompactionContext(
      live,
      { tokens: { output: 100 } },
      undefined,
    );

    expect(events).toEqual([]);
  });

  it("falls back to summary text length when the token count is missing", async () => {
    const events: HarnessEvent[] = [];
    const live = {
      client: { getMessages: vi.fn().mockResolvedValue([] as OpenCodeMessage[]) },
      openCodeSessionId: "session",
      contextEpoch: 0,
      onEvent: (event: HarnessEvent) => events.push(event),
    };

    await emitPostCompactionContext(live, { text: "abcd" }, undefined);

    expect(contextsOf(events).map((event) => event.used)).toEqual([1]);
  });

  it("publishes nothing when neither a summary nor a kept tail is usable", async () => {
    const events: HarnessEvent[] = [];
    const live = {
      client: { getMessages: vi.fn().mockResolvedValue([] as OpenCodeMessage[]) },
      openCodeSessionId: "session",
      contextEpoch: 0,
      onEvent: (event: HarnessEvent) => events.push(event),
    };

    await emitPostCompactionContext(live, {}, undefined);

    expect(events).toEqual([]);
  });

  it("reconstructs the kept tail from keepID and skips reasoning", async () => {
    const events: HarnessEvent[] = [];
    const kept = message(
      { id: "msg_kept", type: "assistant", role: "assistant" },
      [
        { type: "reasoning", text: "not part of the rebuilt prompt" },
        { type: "text", text: "world" },
      ],
    );
    const live = {
      client: {
        getMessages: vi
          .fn()
          .mockResolvedValue([kept, completedCompaction()]),
      },
      openCodeSessionId: "session",
      contextEpoch: 0,
      onEvent: (event: HarnessEvent) => events.push(event),
    };

    await emitPostCompactionContext(live, { tokens: { output: 10 } }, undefined);

    // "[Assistant]: world" is 18 chars; 10 + round(18 / 4) = 15.
    expect(contextsOf(events).map((event) => event.used)).toEqual([10, 15]);
  });

  it("uses a small live baseline when the history carries no token counts", async () => {
    const events: HarnessEvent[] = [];
    const live = {
      client: {
        getMessages: vi
          .fn()
          .mockResolvedValue([completedCompaction("abcd")]),
      },
      openCodeSessionId: "session",
      baselineTokens: 100,
      contextEpoch: 0,
      onEvent: (event: HarnessEvent) => events.push(event),
    };

    await emitPostCompactionContext(live, { tokens: { output: 200 } }, undefined);

    expect(contextsOf(events).map((event) => event.used)).toEqual([200, 301]);
  });

  it("rejects a live baseline that already holds most of the replaced level", async () => {
    const events: HarnessEvent[] = [];
    const live = {
      client: {
        getMessages: vi
          .fn()
          .mockResolvedValue([completedCompaction("abcd")]),
      },
      openCodeSessionId: "session",
      baselineTokens: 700,
      lastContextUsed: 1_000,
      contextEpoch: 0,
      onEvent: (event: HarnessEvent) => events.push(event),
    };

    await emitPostCompactionContext(live, { tokens: { output: 200 } }, undefined);

    expect(contextsOf(events).map((event) => event.used)).toEqual([200, 201]);
  });

  it("ignores a non-finite context window", async () => {
    const events: HarnessEvent[] = [];
    const live = {
      client: { getMessages: vi.fn().mockResolvedValue([] as OpenCodeMessage[]) },
      openCodeSessionId: "session",
      contextEpoch: 0,
      onEvent: (event: HarnessEvent) => events.push(event),
    };

    await emitPostCompactionContext(live, { tokens: { output: 900 } }, NaN);

    expect(contextsOf(events)).toEqual([
      {
        type: "context",
        used: 900,
        prompt: 900,
        cached: 0,
        generated: 0,
        estimated: true,
      },
    ]);
  });
});
