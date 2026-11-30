import { describe, expect, it } from "vitest";
import type { Block } from "./session";
import { findRevealBlock } from "./revealCommand";

function tool(id: string, callId: string, text: string): Block {
  return { id, role: "tool", text, tool: { callId } };
}

describe("findRevealBlock", () => {
  const blocks: Block[] = [
    tool("b1", "call_1", "pnpm test"),
    { id: "b2", role: "assistant", text: "running pnpm test" },
    tool("b3", "call_2", "Run the build"),
  ];

  it("matches the provider call id", () => {
    expect(findRevealBlock(blocks, { callId: "call_2", command: "x" })).toBe(
      "b3",
    );
  });

  it("falls back to the command text", () => {
    expect(findRevealBlock(blocks, { command: "pnpm test" })).toBe("b1");
  });

  it("prefers the newest run of a repeated command", () => {
    const repeated = [...blocks, tool("b4", "call_3", "pnpm test")];
    expect(findRevealBlock(repeated, { command: "pnpm test" })).toBe("b4");
  });

  it("ignores prose that mentions the command", () => {
    expect(findRevealBlock(blocks, { command: "running pnpm" })).toBeNull();
  });

  it("returns null when nothing matches", () => {
    expect(findRevealBlock(blocks, { command: "make" })).toBeNull();
  });
});
