import { describe, expect, it } from "vitest";
import {
  codeToolCallFromCode,
  composeToolTitle,
  extractSearchQuery,
  extractShellCommand,
  extractSkillName,
  extractToolSkillName,
  formatMcpCall,
  mcpToolCallFromCode,
  mcpToolCallsFromCode,
  extractToolPreview,
  isWeakToolTitle,
  MAX_PREVIEW_LINES,
  mergeToolPreview,
  titleFromToolInput,
} from "./preview";

import { toolKindFromName } from "../providers/opencode/opencodeProtocol";

function previewFromTool(
  toolName: string,
  input: Record<string, unknown>,
  content?: unknown,
) {
  const kind = toolKindFromName(toolName);
  return extractToolPreview(
    {
      title: toolName,
      name: toolName,
      kind,
      input,
      rawInput: input,
      content,
    },
    { title: toolName, name: toolName, kind, rawInput: input },
  );
}

describe("tool input change previews", () => {
  it("compares Edit excerpts outside the workspace without inventing file line numbers", () => {
    const preview = previewFromTool("Edit", {
      file_path: "/Users/me/Documents/notes.md",
      old_string: "  before\nkeep\n",
      new_string: "  after\nkeep\n",
    });
    expect(preview).toMatchObject({
      kind: "write",
      path: "/Users/me/Documents/notes.md",
      additions: 1,
      deletions: 1,
      lines: [
        { kind: "del", text: "  before" },
        { kind: "add", text: "  after" },
        { kind: "context", text: "keep" },
      ],
    });
    expect(preview?.lines?.every((line) => line.number === undefined)).toBe(
      true,
    );
  });

  it("preserves whitespace-only replacements, insertions and deletions", () => {
    for (const [before, after, additions, deletions] of [
      ["  ", "    ", 1, 1],
      ["", "new\n", 1, 0],
      ["old\n", "", 0, 1],
      ["same\n", "same\n", 0, 0],
    ] as const) {
      expect(
        previewFromTool("Edit", {
          file_path: "notes.md",
          old_string: before,
          new_string: after,
        }),
      ).toMatchObject({ additions, deletions });
    }
  });

  it("reads complete nested replacement inputs but waits for both strings", () => {
    expect(
      extractToolPreview(
        {
          kind: "edit",
          args: { input: { path: "a.ts", oldText: "old", newText: "new" } },
        },
        {},
      ),
    ).toMatchObject({ additions: 1, deletions: 1 });
    expect(
      previewFromTool("Edit", {
        file_path: "a.ts",
        old_string: "old",
      })?.lines,
    ).toBeUndefined();
  });

  it("finds edits after long unchanged prefixes and counts beyond the preview", () => {
    const prefix = Array.from({ length: 900 }, (_, i) => `line ${i}`).join(
      "\n",
    );
    const preview = previewFromTool("Edit", {
      file_path: "long.md",
      old_string: prefix,
      new_string: `${prefix}\n${Array(20).fill("added").join("\n")}`,
    });
    expect(preview).toMatchObject({ additions: 20, deletions: 0 });
    expect(preview?.lines).toHaveLength(MAX_PREVIEW_LINES);
    expect(preview?.lines?.some((line) => line.text === "added")).toBe(true);
  });

  it("shows Write contents without claiming to know the previous file", () => {
    const preview = previewFromTool(
      "Write",
      {
        file_path: "notes.md",
        content: "  heading\n\nbody\n",
      },
      "File successfully written",
    );
    expect(preview).toMatchObject({
      contentOnly: true,
      lines: [
        { number: 1, kind: "context", text: "  heading" },
        { number: 2, kind: "context", text: "" },
        { number: 3, kind: "context", text: "body" },
      ],
    });
    expect(preview?.additions).toBeUndefined();
    expect(preview?.deletions).toBeUndefined();
    const empty = previewFromTool("Write", {
      file_path: "notes.md",
      content: "",
    });
    expect(mergeToolPreview(empty, preview)?.lines).toEqual([]);
    expect(
      previewFromTool("Read", { file_path: "notes.md" }, "contents")?.lines,
    ).toBeUndefined();
  });

  it("prefers provider diffs and preserves indentation in them", () => {
    const preview = extractToolPreview(
      {
        kind: "edit",
        input: { old_string: "wrong", new_string: "fallback" },
        content: [
          {
            type: "diff",
            path: "a.ts",
            oldText: "  old\n",
            newText: "  new\n",
          },
        ],
      },
      {},
    );
    expect(preview?.lines?.map((line) => line.text)).toEqual([
      "  old",
      "  new",
    ]);
  });
});

describe("extractToolPreview", () => {
  it("reads nested args bags from ACP tool calls", () => {
    const preview = extractToolPreview(
      {
        kind: "read",
        title: "Read",
        rawInput: {
          args: { path: "src/chrome/TitleBar.tsx" },
        },
      },
      {},
    );
    expect(preview).toMatchObject({
      kind: "read",
      path: "src/chrome/TitleBar.tsx",
      fileName: "TitleBar.tsx",
    });
    expect(
      composeToolTitle({
        kind: "read",
        title: "Read",
        path: preview?.path,
        previewKind: preview?.kind,
      }),
    ).toBe("Read src/chrome/TitleBar.tsx");
  });

  it("accepts relative single-segment paths", () => {
    const preview = extractToolPreview(
      { kind: "read", title: "Read", rawInput: { path: "README.md" } },
      {},
    );
    expect(preview?.path).toBe("README.md");
  });

  it("does not treat file contents as a path", () => {
    const preview = extractToolPreview(
      {
        kind: "read",
        title: "Read",
        rawInput: { path: "/** Structured language…" },
      },
      {},
    );
    expect(preview?.path).toBeUndefined();
  });

  it("finds search queries in nested input", () => {
    expect(
      extractSearchQuery([
        { arguments: { pattern: "busyHarness|busy.*tab" } },
      ]),
    ).toBe("busyHarness|busy.*tab");
  });

  it("uses locations when rawInput is empty", () => {
    const preview = extractToolPreview(
      {
        kind: "read",
        title: "Read",
        locations: [{ path: "src/App.tsx" }],
      },
      {},
    );
    expect(preview?.path).toBe("src/App.tsx");
  });

  it("treats glob_pattern as a Find query", () => {
    const preview = extractToolPreview(
      {
        kind: "search",
        title: "Find",
        name: "Glob",
        rawInput: { glob_pattern: "**/*.{json,md}" },
      },
      {},
    );
    expect(preview).toMatchObject({
      kind: "search",
      query: "**/*.{json,md}",
    });
    expect(
      composeToolTitle({
        kind: "search",
        title: "Find",
        query: preview?.query,
        previewKind: preview?.kind,
      }),
    ).toBe("Find **/*.{json,md}");
  });
});

describe("shell command titles", () => {
  it("pulls the command out of nested input bags", () => {
    expect(extractShellCommand({ args: { command: "git status -s" } })).toBe(
      "git status -s",
    );
    expect(extractShellCommand({ cmd: "pwd" })).toBe("pwd");
    expect(extractShellCommand({ command: ["npm", "test"] })).toBe("npm test");
    expect(
      extractShellCommand({}, { rawInput: {} }, { input: { command: "git status" } }),
    ).toBe("git status");
  });

  it("labels execute tools with the command, not the tool name", () => {
    expect(
      composeToolTitle({
        kind: "execute",
        title: "Bash",
        command: "rm -rf /tmp/build",
      }),
    ).toBe("rm -rf /tmp/build");
    expect(titleFromToolInput("bash", "execute", { command: "ls -la" })).toBe(
      "ls -la",
    );
    expect(
      titleFromToolInput("Bash", "execute", {
        description: "List files",
        command: "ls -la",
      }),
    ).toBe("ls -la");
    expect(
      titleFromToolInput("bash", "execute", {
        command: "cat src/lib/harness/preview.ts",
      }),
    ).toBe("Read src/lib/harness/preview.ts");
    expect(
      titleFromToolInput("Bash", "execute", {
        command:
          "sed -n '713,1200p' src/surfaces/AgentTranscript.tsx",
      }),
    ).toBe("Read src/surfaces/AgentTranscript.tsx");
    expect(
      titleFromToolInput("bash", "execute", {
        command: 'grep -n "isReadTool" src/lib/harness/preview.ts',
      }),
    ).toBe("Find isReadTool");
    expect(
      titleFromToolInput("bash", "execute", {
        command: "git diff src/surfaces/AgentTranscript.tsx",
      }),
    ).toBe("git diff src/surfaces/AgentTranscript.tsx");
    expect(
      titleFromToolInput("bash", "execute", {
        command: "sed -i 's/a/b/' src/app.ts",
      }),
    ).toBe("Edit src/app.ts");
    expect(
      titleFromToolInput("bash", "execute", {
        command: "cat package.json > out.json",
      }),
    ).toBe("Write out.json");
  });

  it("does not substitute Claude's description for the command", () => {
    expect(
      titleFromToolInput("Bash", "execute", { description: "List files" }),
    ).toBe("Shell");
    expect(titleFromToolInput("bash", "execute", {})).toBe("Shell");
  });

  it("treats Bash/bash as a weak placeholder so a later command can replace it", () => {
    expect(isWeakToolTitle("Bash")).toBe(true);
    expect(isWeakToolTitle("bash")).toBe(true);
    expect(isWeakToolTitle("ls")).toBe(false);
  });
});

describe("skill titles", () => {
  it("labels a Skill tool with /name", () => {
    expect(extractSkillName({ skill: "code-review" })).toBe("code-review");
    expect(extractSkillName({ args: { skill_name: "commit" } })).toBe("commit");
    expect(extractSkillName({}, { rawInput: {} }, { skill: "code-review" })).toBe(
      "code-review",
    );
    expect(titleFromToolInput("Skill", "skill", { skill: "code-review" })).toBe(
      "Skill /code-review",
    );
    expect(
      composeToolTitle({
        kind: "skill",
        title: "Skill",
        skill: "code-review",
      }),
    ).toBe("Skill /code-review");
  });

  it("does not treat a bare Skill placeholder as the name", () => {
    expect(titleFromToolInput("Skill", "skill", {})).toBe("Skill");
    expect(isWeakToolTitle("Skill")).toBe(true);
    expect(isWeakToolTitle("Skill /code-review")).toBe(false);
  });

  it("reads the id OpenCode sends for the skill tool", () => {
    expect(extractToolSkillName("skill", { id: "humanizer" })).toBe("humanizer");
    expect(titleFromToolInput("Skill", "skill", { id: "humanizer" })).toBe(
      "Skill /humanizer",
    );
  });

  it("ignores an id on tools that are not skills", () => {
    expect(extractToolSkillName("read", { id: "humanizer" })).toBeUndefined();
    expect(
      titleFromToolInput("Skill", "skill", { id: "../../etc/passwd" }),
    ).toBe("Skill");
  });
});

describe("agent titles", () => {
  it("prefers the description, then the subagent type", () => {
    expect(
      titleFromToolInput("Agent", "agent", {
        description: "Explore the auth module",
        subagent_type: "explore",
      }),
    ).toBe("Explore the auth module");
    expect(titleFromToolInput("Task", "agent", { subagent_type: "explore" })).toBe(
      "Explore subagent",
    );
    expect(titleFromToolInput("Agent", "agent", {})).toBe("Subagent");
  });

  it("labels a composed agent kind as Subagent when the title is a placeholder", () => {
    expect(composeToolTitle({ kind: "agent", title: "Task" })).toBe("Subagent");
    expect(
      composeToolTitle({ kind: "agent", title: "Explore the auth module" }),
    ).toBe("Explore the auth module");
  });
});

describe("MCP tool titles", () => {
  it("keeps the server and tool instead of collapsing to Shell", () => {
    expect(toolKindFromName("shell_execute")).toBe("mcp");
    expect(toolKindFromName("sentry_search_issues")).toBe("mcp");
    expect(composeToolTitle({ kind: "mcp", title: "shell_execute" })).toBe(
      "MCP shell · execute",
    );
    expect(
      composeToolTitle({ kind: "mcp", title: "sentry_search_issues" }),
    ).toBe("MCP sentry · search_issues");
    expect(
      composeToolTitle({ kind: "mcp", title: "MCP shell · execute" }),
    ).toBe("MCP shell · execute");
  });

  it("still recognizes native tools that contain shell or read", () => {
    expect(toolKindFromName("shell")).toBe("shell");
    expect(toolKindFromName("execute")).toBe("shell");
    expect(toolKindFromName("read_file")).toBe("read");
    expect(toolKindFromName("grep_search")).toBe("search");
  });

  it("leaves permission names out of the MCP namespace", () => {
    expect(toolKindFromName("external_directory", { mcp: false })).toBe(
      "external_directory",
    );
  });

  it("reads the MCP call nested inside a Code Mode execute", () => {
    expect(
      mcpToolCallFromCode(
        'return await tools["chrome-devtools"].new_page({ url: "file:///tmp/x.html" })',
      ),
    ).toEqual({ server: "chrome-devtools", tool: "new_page" });
    expect(
      mcpToolCallFromCode(
        "return await tools['chrome-devtools']['take_screenshot']({ pageId: 4 })",
      ),
    ).toEqual({ server: "chrome-devtools", tool: "take_screenshot" });
    expect(
      formatMcpCall("chrome-devtools", "take_screenshot"),
    ).toBe("MCP chrome-devtools · take_screenshot");
    expect(mcpToolCallFromCode("return 1 + 1")).toBeUndefined();
  });

  it("reads dot-notation MCP calls and skips host namespaces", () => {
    const code = `const [resources, studios] = await Promise.allSettled([
  tools.opencode.list_mcp_resources({}),
  tools.Roblox_Studio.list_roblox_studios({}),
]);`;
    expect(mcpToolCallsFromCode(code)).toEqual([
      { server: "opencode", tool: "list_mcp_resources" },
      { server: "Roblox_Studio", tool: "list_roblox_studios" },
    ]);
    expect(mcpToolCallFromCode(code)).toEqual({
      server: "Roblox_Studio",
      tool: "list_roblox_studios",
    });
    expect(codeToolCallFromCode(code)).toEqual({
      kind: "mcp",
      title: "MCP Roblox_Studio · list_roblox_studios",
    });
  });

  it("labels host-only and search executes without calling them Shell", () => {
    expect(
      codeToolCallFromCode("return await tools.browser.tabs.open({})"),
    ).toEqual({ kind: "other", title: "Browser · tabs.open" });
    expect(codeToolCallFromCode("return await tools.opencode.models({})")).toEqual(
      { kind: "other", title: "OpenCode · models" },
    );
    expect(
      codeToolCallFromCode('return await search({ query: "mcp", limit: 50 })'),
    ).toEqual({ kind: "search", title: "Find mcp" });
    expect(codeToolCallFromCode("return 1 + 1")).toBeUndefined();
  });
});
