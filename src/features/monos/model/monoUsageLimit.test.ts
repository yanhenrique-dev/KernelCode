import { describe, expect, it } from "vitest";
import { applyHarnessEvent } from "../../../integrations/harness/core/apply";
import { canDispatchQueuedHead } from "../../sessions/model/messageQueue";
import { continuePrompt } from "../../sessions/model/inFlight";

import { newSession, type Session } from "../../sessions/model/session";
import { resumeMonoUsageLimit } from "./monoUsageLimit";

function limited(patch: Partial<Session> = {}): Session {
  return {
    ...newSession("opencode", "/tmp/project"),
    providerSessionId: "old-thread",
    blocks: [
      { id: "request", role: "user", text: "Fix the tests" },
      {
        id: "edit",
        role: "tool",
        text: "",
        tool: { kind: "edit", title: "Edit tests.ts" },
      },
    ],
    busy: false,
    usageLimit: { resetsAt: 1000, resumeAtReset: true },
    ...patch,
  };
}

describe("Mono usage recovery", () => {
  it("continues the stopped work once when there are no queued messages", () => {
    const original = limited();
    const resumed = resumeMonoUsageLimit(original);
    expect(resumed.usageLimit).toBeUndefined();
    expect(resumed.queuedMessages).toHaveLength(1);
    expect(resumed.queuedMessages?.[0].text).toBe(continuePrompt());
    expect(resumed.blocks.slice(0, 2)).toEqual(original.blocks);
    expect(canDispatchQueuedHead(resumed)).toBe(true);
    expect(resumeMonoUsageLimit(resumed)).toBe(resumed);
  });

  it("resumes the existing outbox without adding a duplicate continuation", () => {
    const attachments = [
      {
        id: "file",
        name: "tests.ts",
        kind: "file" as const,
        path: "/tmp/tests.ts",
        size: 10,
        mimeType: "text/plain",
      },
    ];
    const original = limited({
      queueStatus: "paused",
      queuedMessages: [
        {
          id: "first",
          blockId: "first",
          text: "Check this file",
          attachments,
          error: "Quota exceeded",
        },
        { id: "second", text: "Then run tests", attachments: [] },
      ],
    });
    const resumed = resumeMonoUsageLimit(original);
    expect(resumed.blocks).toBe(original.blocks);
    expect(resumed.queuedMessages?.map((message) => message.id)).toEqual([
      "first",
      "second",
    ]);
    expect(resumed.queuedMessages?.[0].attachments).toBe(attachments);
    expect(resumed.queuedMessages?.[0].error).toBeUndefined();
    expect(canDispatchQueuedHead(resumed)).toBe(true);
  });

  it("keeps busy or ordinary conversations unchanged", () => {
    const busy = limited({ busy: true });
    const ordinary = limited({ usageLimit: undefined });
    expect(resumeMonoUsageLimit(busy)).toBe(busy);
    expect(resumeMonoUsageLimit(ordinary)).toBe(ordinary);
  });

  it("parks the outbox again if a quota error interrupts the recovery", () => {
    const resumed = resumeMonoUsageLimit(limited());
    const stopped = applyHarnessEvent(resumed, {
      type: "session.error",
      message: "Quota exceeded",
    });
    expect(stopped.usageLimit).toEqual({});
    expect(stopped.queueStatus).toBe("paused");
    expect(canDispatchQueuedHead(stopped)).toBe(false);
  });
});
