import { describe, expect, it } from "vitest";
import { policyDocumentsFromConfigEntries } from "./opencodePolicies";

function document(path: string, policies: unknown) {
  return { type: "document" as const, path, info: { policies } };
}

describe("policyDocumentsFromConfigEntries", () => {
  it("collects statements from every document that defines policies", () => {
    const entries = [
      { type: "directory" as const, path: "/home/x/.config/opencode" },
      document("/home/x/.config/opencode/opencode.json", [
        { action: "provider.use", resource: "opencode", effect: "allow" },
      ]),
      document("/repo/opencode.json", [
        { action: "mcp.use", resource: "sentry", effect: "deny" },
        { action: "skill.use", resource: "*", effect: "deny" },
      ]),
    ];
    expect(policyDocumentsFromConfigEntries(entries)).toEqual([
      {
        path: "/home/x/.config/opencode/opencode.json",
        statements: [
          { action: "provider.use", resource: "opencode", effect: "allow" },
        ],
      },
      {
        path: "/repo/opencode.json",
        statements: [
          { action: "mcp.use", resource: "sentry", effect: "deny" },
          { action: "skill.use", resource: "*", effect: "deny" },
        ],
      },
    ]);
  });

  it("keeps well-formed unknown actions and drops malformed statements", () => {
    const entries = [
      document("/repo/opencode.json", [
        { action: "provider.use", resource: "opencode", effect: "allow" },
        // A newer provider action stays visible instead of vanishing.
        { action: "shell.use", resource: "x", effect: "allow" },
        // Missing resource.
        { action: "tool.use", effect: "deny" },
        // Unknown effect.
        { action: "tool.use", resource: "bash", effect: "maybe" },
        // Malformed action identifiers.
        { action: "Tool Use", resource: "bash", effect: "deny" },
        { action: "../escape", resource: "bash", effect: "deny" },
        null,
        "garbage",
      ]),
    ];
    expect(policyDocumentsFromConfigEntries(entries)).toEqual([
      {
        path: "/repo/opencode.json",
        statements: [
          { action: "provider.use", resource: "opencode", effect: "allow" },
          { action: "shell.use", resource: "x", effect: "allow" },
        ],
      },
    ]);
  });

  it("ignores everything when no document carries a policies array", () => {
    expect(
      policyDocumentsFromConfigEntries([
        { type: "document" as const, path: "/x.json", info: {} },
        { type: "document" as const, path: "/y.json", info: { policies: {} } },
      ]),
    ).toEqual([]);
  });
});
