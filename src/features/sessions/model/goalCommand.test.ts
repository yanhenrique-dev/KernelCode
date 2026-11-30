import { describe, expect, it } from "vitest";
import {
  hasGoalCommand,
  withGoalCommand,
  withoutGoalCommand,
} from "./goalCommand";

describe("withGoalCommand", () => {
  it("starts an objective and keeps the existing text as its body", () => {
    expect(withGoalCommand("make the tests pass", "")).toBe(
      "/goal make the tests pass",
    );
  });

  it("adds a subcommand to an empty draft", () => {
    expect(withGoalCommand("", "pause")).toBe("/goal pause ");
  });

  it("replaces a leading objective with the subcommand", () => {
    expect(withGoalCommand("/goal ship it today", "clear")).toBe(
      "/goal clear ",
    );
  });

  it("replaces a leading subcommand too", () => {
    expect(withGoalCommand("/goal pause ", "resume")).toBe("/goal resume ");
  });

  it("does not treat a goal mentioned later as the command", () => {
    expect(withGoalCommand("the /goal command is handy", "pause")).toBe(
      "/goal pause the /goal command is handy",
    );
  });
});

describe("hasGoalCommand", () => {
  it("matches a leading goal command", () => {
    expect(hasGoalCommand("/goal ship it")).toBe(true);
    expect(hasGoalCommand("  /goal pause")).toBe(true);
  });

  it("does not match a longer word or a mention later", () => {
    expect(hasGoalCommand("/goalkeeper ship it")).toBe(false);
    expect(hasGoalCommand("the /goal command is handy")).toBe(false);
  });
});

describe("withoutGoalCommand", () => {
  it("removes the whole leading goal line", () => {
    expect(withoutGoalCommand("/goal pause make it pass")).toBe("");
  });

  it("keeps the text that follows the goal line", () => {
    expect(withoutGoalCommand("/goal pause\nfix the tests")).toBe(
      "fix the tests",
    );
  });

  it("leaves a goal mentioned later alone", () => {
    expect(withoutGoalCommand("the /goal command is handy")).toBe(
      "the /goal command is handy",
    );
  });
});
