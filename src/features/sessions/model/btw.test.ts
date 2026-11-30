import { describe, expect, it } from "vitest";
import type { Block } from "./session";
import { btwOpenTargetTurnId } from "./btw";

function turnWithSteer(): Block[] {
  return [
    {
      id: "ask",
      role: "user",
      text: "Do the review",
      durationMs: 1_200,
      startedAt: 1,
      turnModel: {
        harness: "opencode",
        id: "test/model",
        name: "test/model",
      },
    },
    { id: "steer", role: "user", text: "Also check the tests", sentAt: 500 },
    { id: "reply", role: "assistant", text: "Done." },
  ];
}

describe("btwOpenTargetTurnId", () => {
  it("targets a completed turn whose last prompt joined it mid-flight", () => {
    const blocks = turnWithSteer();
    expect(btwOpenTargetTurnId([blocks], blocks, "opencode")).toBe("ask");
  });

  it("still refuses a turn that has not finished", () => {
    const blocks = turnWithSteer();
    blocks[0] = { ...blocks[0], durationMs: undefined };
    expect(btwOpenTargetTurnId([blocks], blocks, "opencode")).toBeUndefined();
  });
});
