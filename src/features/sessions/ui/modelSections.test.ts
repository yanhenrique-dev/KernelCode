import { describe, expect, it } from "vitest";
import type { AgentModel } from "../model/models";
import { buildSections } from "./modelSections";

const go = (id: string, nativeId: string, provider?: AgentModel["provider"]): AgentModel => ({
  id,
  nativeId,
  harness: "opencode",
  name: id,
  ...(provider ? { provider } : {}),
});

describe("buildSections", () => {
  it("keeps OpenCode Go models in their own group when the provider is present", () => {
    const sections = buildSections(
      [
        go("opencode:hy4-flash-free", "hy4-flash-free", {
          id: "opencode",
          name: "OpenCode",
        }),
        go("opencode:opencode-go/hy4-flash-free", "opencode-go/hy4-flash-free", {
          id: "opencode-go",
          name: "OpenCode Go",
        }),
      ],
      [],
      [],
    );
    expect(sections.map((section) => section.id)).toEqual([
      "opencode",
      "opencode-go",
    ]);
    expect(sections[1]?.models).toHaveLength(1);
  });

  it("recovers the provider from a namespaced native id when it is missing", () => {
    const sections = buildSections(
      [
        go("opencode:hy4-flash-free", "hy4-flash-free"),
        go("opencode:opencode-go/hy4-flash-free", "opencode-go/hy4-flash-free"),
      ],
      [],
      [],
    );
    expect(sections.map((section) => section.id)).toEqual([
      "opencode",
      "opencode-go",
    ]);
    expect(sections[1]?.label).toBe("OpenCode Go");
  });
});
