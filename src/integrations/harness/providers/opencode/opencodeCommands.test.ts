import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  listOpenCodeCommands: vi.fn(),
  listOpenCodeSkills: vi.fn(),
}));

vi.mock("./opencode", () => ({
  listOpenCodeCommands: mocks.listOpenCodeCommands,
  listOpenCodeSkills: mocks.listOpenCodeSkills,
}));

import { openCodeCommandProvider } from "./opencodeCommands";

beforeEach(() => {
  mocks.listOpenCodeCommands.mockReset();
  mocks.listOpenCodeSkills.mockReset();
});

describe("openCodeCommandProvider", () => {
  it("offers the server commands as-is", async () => {
    mocks.listOpenCodeCommands.mockResolvedValue([
      { name: "init", description: "guided AGENTS.md setup" },
      { name: "review", description: "review changes" },
      { name: "custom", description: "" },
    ]);

    await expect(
      openCodeCommandProvider.discover({ cwd: "/repo" }),
    ).resolves.toEqual([
      {
        name: "init",
        description: "guided AGENTS.md setup",
        invocation: "init",
        source: "opencode",
        origin: "opencode",
      },
      {
        name: "review",
        description: "review changes",
        invocation: "review",
        source: "opencode",
        origin: "opencode",
      },
      {
        name: "custom",
        description: "",
        invocation: "custom",
        source: "opencode",
        origin: "opencode",
      },
    ]);
  });

  it("adds the goal subcommands the server does not publish", async () => {
    mocks.listOpenCodeCommands.mockResolvedValue([
      { name: "goal", description: "keep working until an objective is met" },
    ]);

    const [goal] = await openCodeCommandProvider.discover({ cwd: "/repo" });

    expect(goal).toMatchObject({
      name: "goal",
      inputHint: "objective",
      subcommands: [
        { name: "pause" },
        { name: "resume" },
        { name: "clear" },
      ],
    });
  });

  it("keeps slash arguments raw for the server", () => {
    expect(openCodeCommandProvider.rawSlashCommands).toBe(true);
  });
});

describe("openCodeCommandProvider skills", () => {
  it("uses the skill id as the invocation and keeps the display name", async () => {
    mocks.listOpenCodeSkills.mockResolvedValue([
      {
        id: "37signals-way",
        name: "37signals-way",
        description: "Build less",
        path: "/repo/.opencode/skills/37signals-way/SKILL.md",
      },
      {
        id: "opencode",
        name: "OpenCode",
        description: "About opencode",
        path: "/builtin/opencode.md",
      },
    ]);

    await expect(
      openCodeCommandProvider.discoverSkills?.({ cwd: "/repo" }),
    ).resolves.toEqual([
      {
        name: "37signals-way",
        description: "Build less",
        invocation: "37signals-way",
        path: "/repo/.opencode/skills/37signals-way/SKILL.md",
        scope: "project",
        source: "opencode",
      },
      {
        name: "OpenCode",
        description: "About opencode",
        invocation: "opencode",
        path: "/builtin/opencode.md",
        scope: "user",
        source: "opencode",
      },
    ]);
  });

  it("scopes Windows skills with a different drive-letter case as project", async () => {
    mocks.listOpenCodeSkills.mockResolvedValue([
      {
        id: "repo-skill",
        name: "Repo skill",
        description: "",
        path: "c:\\repo\\.opencode\\skills\\repo-skill\\SKILL.md",
      },
      {
        id: "user-skill",
        name: "User skill",
        description: "",
        path: "c:\\Users\\me\\.opencode\\skills\\user-skill\\SKILL.md",
      },
    ]);

    const skills = await openCodeCommandProvider.discoverSkills?.({
      cwd: "C:\\repo\\",
    });

    expect(skills?.map((skill) => skill.scope)).toEqual(["project", "user"]);
  });
});
