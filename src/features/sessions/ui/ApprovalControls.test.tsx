import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Block } from "../model/session";
import { ApprovalControls } from "./TranscriptToolCall";

function approvalBlock(allowAlways?: boolean): Block {
  return {
    id: "tool-1",
    role: "tool",
    text: "Run the probe",
    tool: { callId: "call-1", title: "Run the probe", kind: "shell" },
    approval: {
      requestId: 1,
      ...(allowAlways === undefined ? {} : { allowAlways }),
    },
  };
}

describe("ApprovalControls", () => {
  it("does not promise a persistent grant a one-shot provider cannot keep", () => {
    const markup = renderToStaticMarkup(
      <ApprovalControls
        block={approvalBlock(false)}
        onApproval={vi.fn()}
      />,
    );

    expect(markup).toContain("Allow");
    expect(markup).not.toContain("Always allow");
  });

  it("keeps the persistent choice for providers that support it", () => {
    const markup = renderToStaticMarkup(
      <ApprovalControls
        block={approvalBlock(true)}
        onApproval={vi.fn()}
      />,
    );

    expect(markup).toContain("Always allow");
  });
});
