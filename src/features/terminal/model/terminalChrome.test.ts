import { describe, expect, it } from "vitest";
import { isOscColorQuery, oscColorReply } from "./terminalChrome";

describe("osc color query", () => {
  it("detects a palette request", () => {
    expect(isOscColorQuery("?")).toBe(true);
    expect(isOscColorQuery("rgb:0000/0000/0000")).toBe(false);
  });

  it("reports 16-bit rgb for a hex color", () => {
    expect(oscColorReply(11, "#141b1f")).toBe(
      "\x1b]11;rgb:1414/1b1b/1f1f\x1b\\",
    );
    expect(oscColorReply(10, "141b1f")).toBe(
      "\x1b]10;rgb:1414/1b1b/1f1f\x1b\\",
    );
  });

  it("rejects values that are not six hex digits", () => {
    expect(oscColorReply(11, "gggggg")).toBe("");
    expect(oscColorReply(11, "#141b1f0")).toBe("");
    // A six-character payload containing ESC must never reach the PTY.
    expect(oscColorReply(11, "\x1b]2;ab")).toBe("");
  });
});
