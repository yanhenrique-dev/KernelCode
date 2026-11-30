import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { SkillPicker } from "./SkillPicker";
import { PLAN_COMMAND } from "../../sessions/model/plan";
import { COMPACT_COMMAND } from "../../sessions/model/compact";
import { SESSION_FOLDER_COMMAND } from "../../sessions/model/sessionFolderCommand";
import type { Skill } from "../model/skills";

describe("native command picker", () => {
  it("renders native commands and argument hints alongside KernelCode shortcuts", () => {
    const fakeRpc = {
      commands: [
        { name: "plan", source: "builtin", description: "OpenCode planning" },
        {
          name: "compact",
          source: "builtin",
          input: { hint: "[instructions]" },
        },
        {
          name: "workflow",
          source: "custom",
          description: "Choose planners and reviewers",
          input: { hint: "<reviewer> [path]" },
        },
        {
          name: "mcp",
          source: "builtin",
          subcommands: [{ name: "list", usage: "list --all" }],
        },
      ],
    };
    const commands = (fakeRpc.commands as Array<{ name: string; description?: string; source?: string; input?: { hint?: string }; subcommands?: Array<{ name: string; usage?: string }> }>).map(
      (command) => {
        const reserved = new Set(["plan", "compact"]);
        const invocation = [
          reserved.has(command.name)
            ? `opencode:${command.name}`
            : command.name,
        ][0];
        return {
          kind: "native" as const,
          name: command.name,
          description: command.description ?? "",
          invocation,
          source: "opencode" as const,
          origin: command.source,
          ...(command.input?.hint ? { inputHint: command.input.hint } : {}),
          ...(command.subcommands?.length ? { subcommands: command.subcommands } : {}),
        };
      },
    );
    const native: Skill[] = commands;
    const html = renderToStaticMarkup(
      createElement(SkillPicker, {
        skills: [
          SESSION_FOLDER_COMMAND,
          PLAN_COMMAND,
          COMPACT_COMMAND,
          ...native,
        ],
        query: "",
        active: 0,
        creating: false,
        cwd: "/repo",
        onActive: vi.fn(),
        onPick: vi.fn(),
        onStartCreate: vi.fn(),
        onCancelCreate: vi.fn(),
        onCreate: vi.fn(),
      }),
    );
    expect(html).toContain("/opencode:plan");
    expect(html).toContain("/opencode:compact");
    expect(html).toContain("/plan");
    expect(html).toContain("/compact");
    expect(html).toContain("/add-to-folder");
    expect(html).toContain("/workflow");
    expect(html).toContain("Choose planners and reviewers");
    expect(html).toContain("&lt;reviewer&gt; [path]");
    expect(html).toContain("opencode · custom");
    expect(html).toContain("list --all");
  });
});
