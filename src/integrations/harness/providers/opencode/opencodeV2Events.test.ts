import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearActiveTurnIfCurrent,
  IGNORED_EVENT_TYPES,
  inboxFallbackOutcome,
  openCodeV2ContentText,
  openCodeV2PartID,
  openCodeV2TextPart,
  openCodeV2UnknownEventCounts,
  OpenCodeV2InboxTracker,
  parseOpenCodeV2Frame,
  recordUnknownEvent,
  resetOpenCodeV2UnknownEventCounts,
  TEXT_EVENT_TYPES,
  TOOL_EVENT_TYPES,
  wireInputId,
} from "./opencodeV2Events";

function event(data: Record<string, unknown>) {
  return {
    sessionID: "ses_1",
    assistantMessageID: "msg_1",
    ordinal: 0,
    ...data,
  };
}

describe("parseOpenCodeV2Frame", () => {
  it("prefers properties and falls back to data", () => {
    expect(
      parseOpenCodeV2Frame({
        type: "session.text.delta",
        properties: { sessionID: "ses_props" },
        data: { sessionID: "ses_data" },
      }),
    ).toEqual({
      type: "session.text.delta",
      properties: { sessionID: "ses_props" },
    });
    expect(
      parseOpenCodeV2Frame({
        type: "session.text.delta",
        data: { sessionID: "ses_data" },
      }),
    ).toEqual({
      type: "session.text.delta",
      properties: { sessionID: "ses_data" },
    });
  });

  it("rejects frames without a type", () => {
    expect(parseOpenCodeV2Frame({ data: { sessionID: "ses_1" } })).toBeNull();
  });

  it("treats a non-object properties field as absent", () => {
    expect(
      parseOpenCodeV2Frame({
        type: "session.text.delta",
        properties: "not-a-record",
        data: { sessionID: "ses_data" },
      }),
    ).toEqual({
      type: "session.text.delta",
      properties: { sessionID: "ses_data" },
    });
  });
});

describe("openCodeV2TextPart", () => {
  it("builds the part id from message, kind and ordinal", () => {
    expect(openCodeV2PartID("msg_1", "text", 0)).toBe("msg_1:text:0");
    expect(openCodeV2PartID("msg_1", "reasoning", 2)).toBe(
      "msg_1:reasoning:2",
    );
    expect(openCodeV2TextPart("session.text.ended", event({ text: "hi" }), "hi"))
      .toMatchObject({ id: "msg_1:text:0", type: "text", text: "hi" });
    expect(
      openCodeV2TextPart(
        "session.reasoning.started",
        event({ ordinal: 3 }),
        "",
      ),
    ).toMatchObject({ id: "msg_1:reasoning:3", type: "reasoning" });
  });

  it("forwards whitespace-only deltas for text and reasoning", () => {
    expect(
      openCodeV2TextPart(
        "session.text.delta",
        event({ delta: "  \n" }),
        "  \n",
      )?.text,
    ).toBe("  \n");
    expect(
      openCodeV2TextPart(
        "session.reasoning.delta",
        event({ delta: "\n\n" }),
        "\n\n",
      )?.text,
    ).toBe("\n\n");
  });

  it("refuses parts without a message id", () => {
    expect(
      openCodeV2TextPart("session.text.ended", { ordinal: 0 }, "hi"),
    ).toBeNull();
  });

  it("falls back to ordinal 0 for a malformed ordinal", () => {
    for (const ordinal of [NaN, -1, 1.5, "2"]) {
      expect(
        openCodeV2TextPart(
          "session.text.ended",
          event({ ordinal }),
          "hi",
        )?.id,
      ).toBe("msg_1:text:0");
    }
  });
});

describe("openCodeV2ContentText", () => {
  it("joins the text blocks of a tool result", () => {
    expect(
      openCodeV2ContentText([
        { type: "text", text: "one " },
        { type: "image", data: "..." },
        { type: "text", text: "two" },
      ]),
    ).toBe("one two");
  });

  it("returns undefined when there is no text", () => {
    expect(openCodeV2ContentText([{ type: "image" }])).toBeUndefined();
    expect(openCodeV2ContentText(undefined)).toBeUndefined();
    expect(openCodeV2ContentText(42)).toBeUndefined();
  });
});

describe("IGNORED_EVENT_TYPES", () => {
  it("drops the refinements the transcript does not render", () => {
    for (const type of [
      "session.tool.input.delta",
      "session.tool.input.ended",
      "session.step.streamed",
      "session.compaction.delta",
      "session.usage.updated",
      "session.usage.recorded",
      "session.message.content.updated",
      "mcp.tools.changed",
      "server.connected",
      "agent.updated",
    ]) {
      expect(IGNORED_EVENT_TYPES.has(type), type).toBe(true);
    }
  });

  it("keeps the vocabulary the provider and client handle", () => {
    for (const type of [
      ...TEXT_EVENT_TYPES,
      ...TOOL_EVENT_TYPES,
      "session.step.started",
      "session.step.ended",
      "session.step.failed",
      "session.execution.succeeded",
      "session.execution.interrupted",
      "session.execution.failed",
      "session.inbox.delivered",
      "session.compaction.started",
      "session.compaction.ended",
      "session.compaction.failed",
      "session.status",
      "session.idle",
      "session.error",
      "session.retry.scheduled",
      "session.created",
      "session.moved",
      "form.created",
      "form.replied",
      "permission.asked",
      "permission.replied",
    ]) {
      expect(IGNORED_EVENT_TYPES.has(type), type).toBe(false);
    }
  });
});

describe("recordUnknownEvent", () => {
  beforeEach(() => {
    resetOpenCodeV2UnknownEventCounts();
    vi.spyOn(console, "debug").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("counts and logs an unknown event once per type", () => {
    recordUnknownEvent("session.something.new");
    recordUnknownEvent("session.something.new");

    expect(openCodeV2UnknownEventCounts().get("session.something.new")).toBe(2);
    expect(
      vi.mocked(console.debug).mock.calls.filter(([, message]) =>
        String(message).includes("opencode.v2.unknown"),
      ),
    ).toHaveLength(1);
  });

  it("ignores empty types", () => {
    recordUnknownEvent("");
    expect([...openCodeV2UnknownEventCounts().keys()]).toEqual([]);
  });

  it("caps distinct types so a chatty server cannot grow the map forever", () => {
    for (let index = 0; index < 300; index += 1) {
      recordUnknownEvent(`session.unknown.${index}`);
    }
    expect(openCodeV2UnknownEventCounts().size).toBe(256);
    expect(openCodeV2UnknownEventCounts().get("session.unknown.299")).toBe(1);
  });
});

describe("wireInputId", () => {
  it("accepts every input id spelling seen on the wire", () => {
    expect(wireInputId({ inputID: "inp_1" })).toBe("inp_1");
    expect(wireInputId({ assistantMessageID: "msg_1" })).toBe("msg_1");
    expect(wireInputId({ inboxID: "inb_1" })).toBe("inb_1");
    expect(wireInputId({ requestID: "req_1" })).toBe("req_1");
    expect(wireInputId({ messageID: "msg_1" })).toBe("msg_1");
    expect(wireInputId({ inputId: "inp_1", messageId: "msg_1" })).toBe(
      undefined,
    );
  });
});

describe("OpenCodeV2InboxTracker", () => {
  it("does not settle a queued prompt when a compaction end has no id", () => {
    const tracker = new OpenCodeV2InboxTracker();
    tracker.observe("session.inbox.delivered", { inboxID: "msg_compact" });
    tracker.observe("session.inbox.delivered", { inboxID: "msg_prompt" });
    tracker.observe("session.compaction.started", { reason: "manual" });
    tracker.observe("session.compaction.ended", {});
    expect(tracker.outcome("msg_prompt")).toBeUndefined();

    tracker.observe("session.execution.succeeded", {});
    expect(tracker.outcome("msg_compact")).toEqual({ kind: "succeeded" });
    expect(tracker.outcome("msg_prompt")).toEqual({ kind: "succeeded" });
  });

  it("settles a failed compaction by the id on its terminal event", () => {
    const tracker = new OpenCodeV2InboxTracker();
    tracker.observe("session.inbox.delivered", { inboxID: "msg_compact" });
    tracker.observe("session.compaction.started", { reason: "manual" });
    tracker.observe("session.compaction.failed", {
      inboxID: "msg_compact",
      error: "summary failed",
    });

    expect(tracker.outcome("msg_compact")).toEqual({
      kind: "failed",
      error: "summary failed",
    });
  });

  it("settles only the retained tail of deliveries after a long gap", () => {
    const tracker = new OpenCodeV2InboxTracker();
    for (let index = 0; index < 600; index += 1) {
      tracker.observe("session.inbox.delivered", {
        inboxID: `msg_${index}`,
      });
    }

    tracker.observe("session.execution.succeeded", {});
    // Outcomes are bounded too: only the last tracked deliveries can still be
    // reported. The oldest ones are deliberately not kept alive.
    expect(tracker.outcome("msg_0")).toBeUndefined();
    expect(tracker.outcome("msg_599")).toEqual({ kind: "succeeded" });
  });
});

describe("inboxFallbackOutcome", () => {
  it("never settles a turn from a compaction terminal", () => {
    expect(
      inboxFallbackOutcome("session.compaction.ended", {}, "turn"),
    ).toBeUndefined();
    expect(
      inboxFallbackOutcome("session.compaction.failed", {}, "turn"),
    ).toBeUndefined();
  });

  it("settles every kind from the terminal that owns it", () => {
    expect(
      inboxFallbackOutcome("session.execution.succeeded", {}, "turn"),
    ).toEqual({ kind: "succeeded" });
    expect(
      inboxFallbackOutcome("session.execution.failed", { error: "boom" }, "turn"),
    ).toEqual({ kind: "failed", error: "boom" });
    expect(
      inboxFallbackOutcome("session.execution.interrupted", {}, "turn"),
    ).toEqual({ kind: "interrupted" });
    expect(inboxFallbackOutcome("session.idle", {}, "turn")).toEqual({
      kind: "succeeded",
    });
    expect(inboxFallbackOutcome("session.status", {}, "turn")).toEqual({
      kind: "succeeded",
    });
    expect(
      inboxFallbackOutcome("session.compaction.ended", {}, "compaction"),
    ).toEqual({ kind: "succeeded" });
  });

  it("never reports success for a type that is not a terminal", () => {
    expect(inboxFallbackOutcome("session.execution.started", {}, "turn"))
      .toBeUndefined();
    expect(inboxFallbackOutcome("session.step.ended", {}, "turn"))
      .toBeUndefined();
    expect(inboxFallbackOutcome("some.unknown.event", {}, "compaction"))
      .toBeUndefined();
  });
});

describe("clearActiveTurnIfCurrent", () => {
  it("clears the flag only while this turn still owns the live", () => {
    const resolveTurn = () => {};
    const live: { activeTurn: boolean; turnDone: (() => void) | null } = {
      activeTurn: true,
      turnDone: resolveTurn,
    };
    clearActiveTurnIfCurrent(live, resolveTurn);
    expect(live.activeTurn).toBe(false);

    const next = { activeTurn: true, turnDone: null };
    clearActiveTurnIfCurrent(next, resolveTurn);
    expect(next.activeTurn).toBe(true);
  });
});
