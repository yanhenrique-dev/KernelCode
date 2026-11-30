import { describe, expect, it } from "vitest";

import type { OpenCodeMessage } from "./opencodeClient";
import { unsupportedFileTurnToRevert } from "./opencode";

function message(
  id: string,
  role: "user" | "assistant",
  parts: unknown[],
  patch: Record<string, unknown> = {},
): OpenCodeMessage {
  return { info: { id, role, ...patch }, parts };
}

const rejected = (mime: string) => ({
  message: `functionality not supported: file part media type ${mime}`,
});

describe("unsupportedFileTurnToRevert", () => {
  it("finds the preceding user when 2.3.2 omits parentID", () => {
    const messages = [
      message("u1", "user", [
        { type: "file", mime: "image/x-unsupported" },
      ]),
      message("a1", "assistant", [], {
        error: rejected("image/x-unsupported"),
        time: { created: 20 },
      }),
    ];

    expect(unsupportedFileTurnToRevert(messages)).toBe("u1");
  });

  it("still prefers an explicit parentID", () => {
    const messages = [
      message("u1", "user", [{ type: "file", mime: "image/png" }]),
      message("u2", "user", [
        { type: "file", mime: "image/x-unsupported" },
      ]),
      message("a1", "assistant", [], {
        parentID: "u1",
        error: rejected("image/png"),
        time: { created: 30 },
      }),
    ];

    expect(unsupportedFileTurnToRevert(messages)).toBe("u1");
  });

  it("ignores a failure without a matching file part", () => {
    const messages = [
      message("u1", "user", [{ type: "file", mime: "image/png" }]),
      message("a1", "assistant", [], {
        error: rejected("image/webp"),
        time: { created: 20 },
      }),
    ];

    expect(unsupportedFileTurnToRevert(messages)).toBeUndefined();
  });

  it("matches the rejected media type case-insensitively", () => {
    const messages = [
      message("u1", "user", [
        { type: "file", mime: "IMAGE/X-UNSUPPORTED" },
      ]),
      message("a1", "assistant", [], {
        error: rejected("image/x-unsupported"),
        time: { created: 20 },
      }),
    ];

    expect(unsupportedFileTurnToRevert(messages)).toBe("u1");
  });

  it("does not revert a turn whose dangerous MIME differs from the error", () => {
    const messages = [
      message("u1", "user", [
        { type: "file", mime: "image/svg+xml", filename: "icon.svg" },
      ]),
      message("a1", "assistant", [], {
        error: rejected("image/png"),
        time: { created: 20 },
      }),
    ];

    expect(unsupportedFileTurnToRevert(messages)).toBeUndefined();
  });

  it("ignores a failure without a creation time", () => {
    const messages = [
      message("u1", "user", [
        { type: "file", mime: "image/x-unsupported" },
      ]),
      message("a1", "assistant", [], {
        error: rejected("image/x-unsupported"),
      }),
    ];

    expect(unsupportedFileTurnToRevert(messages)).toBeUndefined();
  });

  it("picks the failure that is not already followed by a successful turn", () => {
    const badFile = [{ type: "file", mime: "image/x-unsupported" }];
    const messages = [
      message("u1", "user", badFile),
      message("a1", "assistant", [], {
        error: rejected("image/x-unsupported"),
        time: { created: 10 },
      }),
      message("a2", "assistant", [], { time: { created: 20 } }),
      message("u2", "user", badFile),
      message("a3", "assistant", [], {
        error: rejected("image/x-unsupported"),
        time: { created: 30 },
      }),
    ];

    expect(unsupportedFileTurnToRevert(messages)).toBe("u2");
  });
});
