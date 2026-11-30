// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../integrations/harness/core/registry", () => ({
  getHarness: () => ({
    commands: {
      discover: async () => [
        {
          name: "plan",
          description: "Plan with the provider",
          invocation: "plan",
          source: "opencode",
        },
        {
          name: "review",
          description: "Provider review",
          invocation: "review",
          source: "opencode",
        },
      ],
    },
  }),
}));

import { invalidateSkills, loadSkills } from "./skills";

beforeEach(() => invalidateSkills());

describe("native command invocation", () => {
  it("escapes a reserved name so the host command cannot capture it", async () => {
    const skills = await loadSkills({ cwd: "/project", harness: "opencode" });

    expect(skills.find((skill) => skill.name === "plan")?.invocation).toBe(
      "opencode:plan",
    );
    expect(skills.find((skill) => skill.name === "review")?.invocation).toBe(
      "review",
    );
  });
});
