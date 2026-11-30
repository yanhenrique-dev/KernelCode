import { describe, expect, it } from "vitest";
import type { Block } from "./session";
import { t as translate } from "../../../shared/lib/locale";
import {
  editVerb,
  nestedScrollAbsorbsWheel,
  proseSummary,
  resolveToolCallDisplay,
  subagentModelName,
  subagentReport,
  toolActivityLabel,
  toolActivityPhase,
  toolCallLabel,
} from "./transcriptActivity";

describe("toolCallLabel", () => {
  it("shows the shell command, not the tool name", () => {
    expect(
      toolCallLabel({
        id: "a",
        role: "tool",
        text: "git status -s",
        tool: { kind: "execute", title: "git status -s" },
      }),
    ).toBe("git status -s");
    expect(
      toolCallLabel({
        id: "b",
        role: "tool",
        text: "Skill /code-review",
        tool: { kind: "skill", title: "Skill /code-review" },
      }),
    ).toBe("Skill /code-review");
  });

  it("hides Codex's shell launcher on commands that stay commands", () => {
    expect(
      toolCallLabel({
        id: "wrapped",
        role: "tool",
        text: `/bin/zsh -lc "npm test -- --run src/lib/app.test.ts"`,
        tool: {
          kind: "execute",
          title: `/bin/zsh -lc "npm test -- --run src/lib/app.test.ts"`,
        },
      }),
    ).toBe("npm test -- --run src/lib/app.test.ts");
  });

  it("renders file-reading bash as a Read/Find label", () => {
    expect(
      toolCallLabel({
        id: "c",
        role: "tool",
        text: "cat src/lib/appearance.ts",
        tool: { kind: "execute", title: "cat src/lib/appearance.ts" },
      }),
    ).toBe("Read src/lib/appearance.ts");
    expect(
      toolCallLabel(
        {
          id: "d",
          role: "tool",
          text: "cat /Users/me/proj/src/lib/appearance.ts",
          tool: {
            kind: "execute",
            title: "cat /Users/me/proj/src/lib/appearance.ts",
          },
        },
        "/Users/me/proj",
      ),
    ).toBe("Read src/lib/appearance.ts");
  });
});

describe("editVerb", () => {
  it("canonicalises past-tense harness phrasing", () => {
    expect(editVerb("Edited src/App.tsx")).toBe("Edit");
    expect(editVerb("Deleted src/old.ts")).toBe("Delete");
    expect(editVerb("Renamed src/a.ts")).toBe("Move");
    expect(editVerb("Created src/new.ts")).toBe("Create");
    expect(editVerb("Wrote src/new.ts")).toBe("Write");
  });

  it("falls back to Edit for unknown phrasing", () => {
    expect(editVerb("Patching src/App.tsx")).toBe("Edit");
    expect(editVerb("")).toBe("Edit");
  });
});

describe("resolveToolCallDisplay", () => {
  it("opens the exact path shown in the label, even when preview.path disagrees", () => {
    // Two skills named SKILL.md: one under the provider's own skills folder
    // (what the label names, from issue #322) and one under the project's
    // .claude/skills that a preview field points at instead.
    const label = "Read /Users/dev/.codex/skills/zuse/SKILL.md";
    const preview = {
      kind: "read" as const,
      path: "/Users/dev/project/.claude/skills/custom-skill/SKILL.md",
      fileName: "SKILL.md",
    };
    const result = resolveToolCallDisplay(label, preview, "/Users/dev/project");
    expect(result.target).toBe("/Users/dev/.codex/skills/zuse/SKILL.md");
    expect(result.filePath).toBe(result.target);
    expect(result.filePath).not.toBe(preview.path);
  });

  it("still resolves from preview.path when the label carries no literal path", () => {
    const preview = {
      kind: "read" as const,
      path: "/Users/dev/project/src/App.tsx",
      fileName: "App.tsx",
    };
    const result = resolveToolCallDisplay(
      "Read",
      preview,
      "/Users/dev/project",
    );
    expect(result.target).toBe("src/App.tsx");
    expect(result.filePath).toBe("/Users/dev/project/src/App.tsx");
  });

  it("falls back to the raw label when there is no recognisable action", () => {
    const result = resolveToolCallDisplay(
      "Thinking",
      undefined,
      "/Users/dev/project",
    );
    expect(result.action).toBeUndefined();
    expect(result.target).toBeUndefined();
  });

  it("flags a write preview whose own path disagrees with the label's file", () => {
    // Same two-SKILL.md situation as above, but for a write: the row must
    // still open the label's file, and must not show it a diff meant for the
    // other one.
    const label = "Edit /Users/dev/.codex/skills/zuse/SKILL.md";
    const preview = {
      kind: "write" as const,
      path: "/Users/dev/project/.claude/skills/custom-skill/SKILL.md",
      fileName: "SKILL.md",
    };
    const result = resolveToolCallDisplay(label, preview, "/Users/dev/project");
    expect(result.filePath).toBe("/Users/dev/.codex/skills/zuse/SKILL.md");
    expect(result.previewMatchesFile).toBe(false);
  });

  it("keeps the write preview when its path agrees with the label's file", () => {
    const label = "Edit src/App.tsx";
    const preview = {
      kind: "write" as const,
      path: "/Users/dev/project/src/App.tsx",
      fileName: "App.tsx",
    };
    const result = resolveToolCallDisplay(label, preview, "/Users/dev/project");
    expect(result.filePath).toBe("/Users/dev/project/src/App.tsx");
    expect(result.previewMatchesFile).toBe(true);
  });

  it("keeps the write preview when the label carries no literal path of its own", () => {
    const preview = {
      kind: "write" as const,
      path: "/Users/dev/project/src/App.tsx",
      fileName: "App.tsx",
    };
    const result = resolveToolCallDisplay(
      "Write",
      preview,
      "/Users/dev/project",
    );
    expect(result.previewMatchesFile).toBe(true);
  });

  it("falls back to the write preview's path when the label's target is plain English, not a filename", () => {
    // A harness can phrase an edit's label as a description ("dependency
    // versions") rather than a path. That description does not look like a
    // file, so the row must still open and diff the preview's real file
    // instead of failing to resolve anything.
    const label = "Edit dependency versions";
    const preview = {
      kind: "write" as const,
      path: "/Users/dev/project/package.json",
      fileName: "package.json",
    };
    const result = resolveToolCallDisplay(label, preview, "/Users/dev/project");
    expect(result.target).toBe("package.json");
    expect(result.filePath).toBe("/Users/dev/project/package.json");
    expect(result.previewMatchesFile).toBe(true);
  });

  it("still trusts a label's own path over the write preview when it looks like a file", () => {
    const label = "Edit /Users/dev/.codex/skills/zuse/SKILL.md";
    const preview = {
      kind: "write" as const,
      path: "/Users/dev/project/.claude/skills/custom-skill/SKILL.md",
      fileName: "SKILL.md",
    };
    const result = resolveToolCallDisplay(label, preview, "/Users/dev/project");
    expect(result.target).toBe("/Users/dev/.codex/skills/zuse/SKILL.md");
  });

  it("does not treat an unresolved write-preview path as a confirmed match", () => {
    // The preview's own path is relative and cwd is unknown here, so it
    // cannot be resolved at all - that is not the same as it agreeing with
    // the label's file, and must not be shown as though it were.
    const label = "Edit /Users/dev/project/src/App.tsx";
    const preview = {
      kind: "write" as const,
      path: "src/App.tsx",
      fileName: "App.tsx",
    };
    const result = resolveToolCallDisplay(label, preview, undefined);
    expect(result.filePath).toBe("/Users/dev/project/src/App.tsx");
    expect(result.previewMatchesFile).toBe(false);
  });

  it("trusts a label target with a line:column suffix over a disagreeing write preview", () => {
    // "main.ts:12" does not end in ".ts" once the location suffix is
    // counted, so a plain extension check on the label text alone rejects
    // it. resolveWorkspacePath already strips that suffix, so the trust
    // check must go through it instead of looksLikeFilePath directly.
    const label = "Edit src/main.ts:12";
    const preview = {
      kind: "write" as const,
      path: "/Users/dev/project/other.ts",
      fileName: "other.ts",
    };
    const result = resolveToolCallDisplay(label, preview, "/Users/dev/project");
    expect(result.target).toBe("src/main.ts:12");
    expect(result.filePath).toBe("/Users/dev/project/src/main.ts");
    expect(result.previewMatchesFile).toBe(false);
  });

  it("trusts a Windows-style label target ending in an extensionless filename", () => {
    // Backslash separators mean looksLikeFilePath's own "/" check never
    // fires, and "Dockerfile" alone has no dot extension - resolving through
    // resolveWorkspacePath (which normalises slashes first) is what makes
    // this recognisable as a real path instead of plain English.
    const label = "Read C:\\repo\\docker\\Dockerfile";
    const result = resolveToolCallDisplay(label, undefined, "C:/repo");
    expect(result.target).toBe("C:\\repo\\docker\\Dockerfile");
    expect(result.filePath).toBe("C:/repo/docker/Dockerfile");
  });
});

describe("nestedScrollAbsorbsWheel", () => {
  const overflowing = {
    scrollTop: 40,
    scrollHeight: 200,
    clientHeight: 80,
  };

  it("lets the parent handle the wheel when the list does not overflow", () => {
    expect(
      nestedScrollAbsorbsWheel(
        { scrollTop: 0, scrollHeight: 80, clientHeight: 80 },
        -20,
      ),
    ).toBe(false);
  });

  it("consumes scrolling that still has room inside the list", () => {
    expect(nestedScrollAbsorbsWheel(overflowing, -20)).toBe(true);
    expect(nestedScrollAbsorbsWheel(overflowing, 20)).toBe(true);
  });

  it("releases the wheel at the edges so the transcript can take over", () => {
    expect(
      nestedScrollAbsorbsWheel({ ...overflowing, scrollTop: 0 }, -20),
    ).toBe(false);
    expect(
      nestedScrollAbsorbsWheel({ ...overflowing, scrollTop: 120 }, 20),
    ).toBe(false);
  });
});

describe("proseSummary", () => {
  it("reduces a paragraph to one plain line", () => {
    expect(
      proseSummary(
        "**Full checks pass** — `cargo fmt` and 134 tests.\n\nBumping:",
      ),
    ).toBe("Full checks pass — cargo fmt and 134 tests.");
  });

  it("skips fenced code and list markers", () => {
    expect(
      proseSummary("```ts\nconst a = 1;\n```\n\n- Ran [checks](x.md)"),
    ).toBe("Ran checks");
  });
});

describe("subagent model labels", () => {
  it("keeps unknown model IDs and leaves unspecified models blank", () => {
    const row = (model?: string): Block => ({
      id: "agent",
      role: "tool",
      text: "Review",
      agentRun: { name: "Review", model, steps: [] },
    });
    expect(subagentModelName(row("opencode:claude-sonnet-4.6"))).toBe("Claude Sonnet 4.6");
    expect(subagentModelName(row("custom-model-v2"))).toBe("custom-model-v2");
    for (const model of [undefined, "", "auto", "inherit", "default"])
      expect(subagentModelName(row(model))).toBeUndefined();
  });
});

describe("toolActivityPhase and labels", () => {
  const block = (status: string, extra: Record<string, unknown> = {}): Block => ({
    id: "t",
    role: "tool",
    text: "pnpm test",
    tool: { kind: "shell", status },
    ...extra,
  });

  it("separates waiting, running, done and failed", () => {
    expect(
      toolActivityPhase(
        block("pending", { approval: { requestId: 1 } }),
      ),
    ).toBe("waiting");
    expect(toolActivityPhase(block("running"))).toBe("running");
    expect(toolActivityPhase(block("completed"))).toBe("done");
    expect(toolActivityPhase(block("failed"))).toBe("failed");
    expect(
      toolActivityPhase(block("completed", { approval: { requestId: 1, decided: "deny" } })),
    ).toBe("failed");
  });

  it("speaks the command in the call's own tense", () => {
    for (const [status, key] of [
      ["pending", "transcript.activity.shell_waiting"],
      ["running", "transcript.activity.shell_running"],
      ["completed", "transcript.activity.shell_done"],
      ["failed", "transcript.activity.shell_failed"],
    ] as const) {
      const phase = toolActivityPhase(
        status === "pending"
          ? block(status, { approval: { requestId: 1 } })
          : block(status),
      );
      expect(toolActivityLabel(block(status), phase)).toBe(translate("en", key));
      expect(toolActivityLabel(block(status), phase, (key2) => translate("pt-BR", key2))).toBe(
        translate("pt-BR", key),
      );
    }
  });

  it("speaks an edit in its own tense and leaves other tools alone", () => {
    const edit: Block = {
      id: "e",
      role: "tool",
      text: "write",
      tool: { kind: "write", status: "running", preview: { kind: "write", path: "src/app.ts" } },
    };
    expect(toolActivityLabel(edit, "running")).toBe("Editing file");
    expect(toolActivityLabel(edit, "done")).toBe("Edited file");
    const read: Block = {
      id: "r",
      role: "tool",
      text: "read",
      tool: { kind: "read", status: "completed" },
    };
    expect(toolActivityLabel(read, "done")).toBeNull();
  });
});

describe("subagentReport", () => {
  it("shows the child's final message instead of the spawn tool detail", () => {
    const block: Block = {
      id: "spawn",
      role: "tool",
      text: "Subagent",
      tool: {
        callId: "c1",
        title: "Subagent",
        kind: "agent",
        status: "completed",
        detail: "spawn output",
      },
      agentRun: { name: "Subagent", steps: [], summary: "CHILD" },
    };

    expect(subagentReport(block)).toBe("CHILD");
    expect(subagentReport({ ...block, agentRun: undefined })).toBe(
      "spawn output",
    );
  });
});
