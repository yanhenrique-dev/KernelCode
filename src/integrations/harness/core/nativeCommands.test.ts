import { describe, expect, it } from "vitest";
import { splitNativeCommand } from "./nativeCommands";

describe("splitNativeCommand", () => {
  it("splits the command name from its arguments", () => {
    expect(splitNativeCommand("/kernelcode-verify all")).toEqual({
      name: "kernelcode-verify",
      text: "all",
    });
    expect(splitNativeCommand("  /goal ")).toEqual({
      name: "goal",
      text: "",
    });
    expect(
      splitNativeCommand("/team/review src/auth.ts\nwith extra context"),
    ).toEqual({
      name: "team/review",
      text: "src/auth.ts\nwith extra context",
    });
  });

  it("ignores text that is not a slash command", () => {
    expect(splitNativeCommand("hello /goal")).toBeNull();
    expect(splitNativeCommand("/")).toBeNull();
  });
});
