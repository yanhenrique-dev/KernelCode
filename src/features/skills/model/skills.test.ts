const fsMocks = vi.hoisted(() => ({
  createPath: vi.fn(),
  homeDir: vi.fn(),
  listSkills: vi.fn(),
  readTextFile: vi.fn(),
  writeTextFile: vi.fn(),
}));

vi.mock("../../../platform/tauri/fs", () => fsMocks);

import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  BUILTIN_CREATE_SKILL,
  applySkillsToTurn,
  blankSkillMarkdown,
  createBlankSkill,
  injectSkillPrompt,
  isValidSkillName,
  mergeCatalog,
  rankSkills,
  replaceSlashToken,
  skillNamesInText,
  skillTextParts,
  slashTokenAt,
  slugSkillName,
  stripSkillTokens,
  type Skill,
} from "./skills";
import type { DiscoveredSkill } from "../../../platform/tauri/fs";

const review: Skill = {
  kind: "file",
  name: "review-pr",
  description: "Review pull requests against team standards.",
  invocation: "review-pr",
  path: "/tmp/.agents/skills/review-pr/SKILL.md",
  scope: "project",
  source: "agents",
};

const native: Skill = {
  kind: "file",
  name: "cursor-only",
  description: "Cursor native helper",
  invocation: "cursor-only",
  path: "/tmp/.cursor/skills/cursor-only/SKILL.md",
  scope: "project",
  source: "opencode",
};

const releaseDiscovered: DiscoveredSkill = {
  id: "release",
  name: "Git Release",
  description: "Prepare release notes and version bumps.",
  path: "/repo/.opencode/skills/release/SKILL.md",
  scope: "project",
  source: "opencode",
};

describe("slashTokenAt", () => {
  it("reads the /token the cursor is in", () => {
    expect(slashTokenAt("/cre", 4)).toEqual({
      start: 0,
      end: 4,
      query: "cre",
    });
    expect(slashTokenAt("please /rev", 11)).toEqual({
      start: 7,
      end: 11,
      query: "rev",
    });
    expect(slashTokenAt("/skill:arch", 11)).toEqual({
      start: 0,
      end: 11,
      query: "skill:arch",
    });
  });

  it("ignores URLs and paths", () => {
    expect(slashTokenAt("https://example.com", 12)).toBeNull();
    expect(slashTokenAt("/Users/me", 4)).toBeNull();
    expect(slashTokenAt("foo/bar", 4)).toBeNull();
  });

  it("closes after a space", () => {
    expect(slashTokenAt("/review-pr now", 14)).toBeNull();
  });
});

describe("replaceSlashToken", () => {
  it("inserts an exact invocation and a trailing space", () => {
    expect(
      replaceSlashToken(
        "/cre",
        { start: 0, end: 4, query: "cre" },
        "create-skill",
      ),
    ).toBe("/create-skill ");
    expect(
      replaceSlashToken(
        "x /r y",
        { start: 2, end: 4, query: "r" },
        "review-pr",
      ),
    ).toBe("x /review-pr y");
    expect(
      replaceSlashToken(
        "/arch",
        { start: 0, end: 5, query: "arch" },
        "skill:architect",
      ),
    ).toBe("/skill:architect ");
  });
});

describe("skillNamesInText", () => {
  it("collects unique /skill tokens", () => {
    expect(skillNamesInText("/create-skill write a deploy skill")).toEqual([
      "create-skill",
    ]);
    expect(skillNamesInText("/review-pr /create-skill /review-pr")).toEqual([
      "review-pr",
      "create-skill",
    ]);
    expect(skillNamesInText("path /tmp/foo")).toEqual([]);
  });
});

describe("skillTextParts", () => {
  const names = new Set(["review-pr", "create-skill", "skill:architect"]);

  it("marks known /skill tokens", () => {
    expect(skillTextParts("/review-pr look at auth", names)).toEqual([
      { text: "/review-pr", skill: true },
      { text: " look at auth", skill: false },
    ]);
  });

  it("marks a known namespaced invocation", () => {
    expect(skillTextParts("/skill:architect inspect this", names)).toEqual([
      { text: "/skill:architect", skill: true },
      { text: " inspect this", skill: false },
    ]);
  });

  it("leaves unknown /tokens as plain text", () => {
    expect(skillTextParts("see /not-a-skill please", names)).toEqual([
      { text: "see /not-a-skill please", skill: false },
    ]);
  });

  it("splits multiple skills", () => {
    expect(skillTextParts("/review-pr then /create-skill", names)).toEqual([
      { text: "/review-pr", skill: true },
      { text: " then ", skill: false },
      { text: "/create-skill", skill: true },
    ]);
  });

  it("ignores skill tokens inside Markdown blockquotes", () => {
    const text = "/review-pr\n> /create-skill\n  > /review-pr";
    expect(slashTokenAt(text, text.indexOf("/create-skill") + 3)).toBeNull();
    expect(skillNamesInText(text)).toEqual(["review-pr"]);
    expect(
      skillTextParts(text, names)
        .filter((part) => part.skill)
        .map((part) => part.text),
    ).toEqual(["/review-pr"]);
  });
});

describe("applySkillsToTurn", () => {
  it("attaches file skills by id and strips the tokens for opencode", async () => {
    fsMocks.listSkills.mockResolvedValue([releaseDiscovered]);
    fsMocks.readTextFile.mockResolvedValue("ignored body");
    const context = { harness: "opencode" as const, cwd: "/repo" };
    await expect(
      applySkillsToTurn("prepare the /release notes", context),
    ).resolves.toEqual({ text: "prepare the notes", skillIds: ["release"] });
  });

  it("keeps the builtin create-skill body inline for opencode turns", async () => {
    fsMocks.listSkills.mockResolvedValue([]);
    const context = { harness: "opencode" as const, cwd: "/repo" };
    await expect(
      applySkillsToTurn("/create-skill make one", context),
    ).resolves.toMatchObject({
      text: expect.stringContaining("The user invoked skill"),
      skillIds: [],
    });
  });

  it("returns the untouched text when no token resolves", async () => {
    fsMocks.listSkills.mockResolvedValue([releaseDiscovered]);
    const context = { harness: "opencode" as const, cwd: "/repo" };
    await expect(
      applySkillsToTurn("/unknown do this", context),
    ).resolves.toEqual({ text: "/unknown do this", skillIds: [] });
  });
});

describe("stripSkillTokens", () => {
  it("removes matched tokens and trims the seams", () => {
    expect(stripSkillTokens("run /release now", ["release"])).toBe("run now");
    expect(stripSkillTokens("/release check", ["release"])).toBe("check");
    expect(stripSkillTokens("end /release", ["release"])).toBe("end");
    expect(stripSkillTokens("use /a and /b", ["a", "b"])).toBe("use and");
    expect(stripSkillTokens("keep /release.md intact", ["release"])).toBe(
      "keep /release.md intact",
    );
    expect(stripSkillTokens("no tokens", [])).toBe("no tokens");
  });
});

describe("injectSkillPrompt", () => {
  it("prefixes invoked skill bodies and keeps the user text", () => {
    const out = injectSkillPrompt("/review-pr look at auth", [review], {
      "review-pr": "# Review\n\nBe strict.",
    });
    expect(out).toContain("## /review-pr");
    expect(out).toContain("Be strict.");
    expect(out.endsWith("/review-pr look at auth")).toBe(true);
  });

  it("returns the original text when nothing matches", () => {
    expect(injectSkillPrompt("hello", [], {})).toBe("hello");
  });
});

describe("mergeCatalog", () => {
  it("lets .agents win, then KernelCode create-skill, then provider skills", () => {
    const catalog = mergeCatalog([
      {
        id: "review-pr",
        name: "review-pr",
        description: "from agents",
        path: "/p/.agents/skills/review-pr/SKILL.md",
        scope: "project",
        source: "agents",
      },
      {
        id: "review-pr",
        name: "review-pr",
        description: "from claude",
        path: "/p/.claude/skills/review-pr/SKILL.md",
        scope: "project",
        source: "claude",
      },
      {
        id: "create-skill",
        name: "create-skill",
        description: "claude native",
        path: "/home/.claude/skills/create-skill/SKILL.md",
        scope: "user",
        source: "claude",
      },
      {
        id: "cursor-only",
        name: "cursor-only",
        description: "native",
        path: "/p/.cursor/skills/cursor-only/SKILL.md",
        scope: "project",
        source: "opencode",
      },
    ]);
    expect(catalog.find((s) => s.invocation === "review-pr")?.description).toBe(
      "from agents",
    );
    expect(catalog.find((s) => s.invocation === "create-skill")).toEqual(
      BUILTIN_CREATE_SKILL,
    );
    expect(catalog.find((s) => s.invocation === "cursor-only")?.source).toBe(
      "opencode",
    );
  });

  it("keeps the display name and the path-derived invocation apart", () => {
    const skill = mergeCatalog([releaseDiscovered]).find(
      (item) => item.invocation === "release",
    );
    expect(skill?.name).toBe("Git Release");
    expect(
      skill?.kind === "file" || skill?.kind === "builtin"
        ? skill.invocation
        : "",
    ).toBe("release");
  });
});

describe("rankSkills", () => {
  it("puts create-skill first when the query is empty", () => {
    const ranked = rankSkills([native, review, BUILTIN_CREATE_SKILL], "");
    expect(ranked.map((s) => s.name)).toEqual([
      "create-skill",
      "cursor-only",
      "review-pr",
    ]);
  });

  it("fuzzy-matches names ahead of descriptions", () => {
    const ranked = rankSkills([native, review, BUILTIN_CREATE_SKILL], "rev");
    expect(ranked[0]?.name).toBe("review-pr");
  });

  it("gives the built-in row its exact invocation", () => {
    expect(BUILTIN_CREATE_SKILL.invocation).toBe("create-skill");
  });

});

describe("skill names", () => {
  it("slugs and validates", () => {
    expect(slugSkillName("Review PR")).toBe("review-pr");
    expect(isValidSkillName("review-pr")).toBe(true);
    expect(isValidSkillName("Review")).toBe(false);
    expect(isValidSkillName("-nope")).toBe(false);
  });

  it("writes a starter SKILL.md", () => {
    const md = blankSkillMarkdown("review-pr");
    expect(md).toContain("name: review-pr");
    expect(md).toContain("# Review Pr");
  });
});

describe("createBlankSkill", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("refuses to replace an existing SKILL.md", async () => {
    fsMocks.readTextFile.mockResolvedValueOnce("# Review\n\nKeep these steps.");

    await expect(
      createBlankSkill({ cwd: "/projects/a", name: "review", scope: "project" }),
    ).rejects.toThrow(/already exists/);
    expect(fsMocks.writeTextFile).not.toHaveBeenCalled();
  });

  it("writes the template for a name that is free", async () => {
    fsMocks.readTextFile.mockRejectedValueOnce(new Error("missing"));

    await createBlankSkill({
      cwd: "/projects/a",
      name: "review",
      scope: "project",
    });

    expect(fsMocks.writeTextFile).toHaveBeenCalledWith(
      "/projects/a/.agents/skills/review/SKILL.md",
      blankSkillMarkdown("review"),
    );
  });
});
