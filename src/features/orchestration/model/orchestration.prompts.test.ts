import { describe, expect, it } from "vitest";
import { visibleUserPrompt, workerTurnPrompt } from "./orchestration";
import { installOrchestrationTestHooks } from "../../../test/fixtures/orchestration";

installOrchestrationTestHooks();

describe("worker assignment prompts", () => {
  it("keeps the task text and wraps it in the assignment envelope", () => {
    const sent = workerTurnPrompt("Review the branch.", ["src/App.tsx"]);
    expect(sent.startsWith("Review the branch.")).toBe(true);
    expect(sent).toContain("<kernelcode_assignment>");
    expect(sent).toContain("src/App.tsx");
    expect(sent).toContain("override any contradictory wording");
    expect(sent).toContain("stage, commit, push");
    expect(sent).toContain(
      "Git finalization remains the lead's responsibility",
    );
    expect(visibleUserPrompt(sent)).toBe("Review the branch.");
  });
});
