import { describe, expect, it } from "vitest";
import type { Block, HarnessId } from "./session";
import {
  buildSecondOpinionCard,
  buildSecondOpinionPrompt,
  harnessForTurn,
  secondOpinionTargets,
  turnEditedFiles,
  turnReport,
  turnUserRequest,
} from "./secondOpinion";

function user(id: string, text: string): Block {
  return { id, role: "user", text };
}

function assistant(id: string, text: string): Block {
  return { id, role: "assistant", text };
}

function edit(id: string, path: string): Block {
  return {
    id,
    role: "tool",
    text: `Edited ${path}`,
    tool: {
      kind: "edit",
      title: `Edited ${path}`,
      status: "completed",
      preview: { kind: "write", path, fileName: path.split("/").pop() },
    },
  };
}

describe("harnessForTurn", () => {
  it("prefers provider provenance recorded on the turn", () => {
    const turn: Block[] = [
      {
        ...user("u", "go"),
        turnModel: {
          harness: "opencode",
          id: "opencode:glm-5",
          name: "GLM 5",
        },
      },
      assistant("a", "done"),
    ];
    expect(harnessForTurn(turn, turn, "opencode")).toBe("opencode");
  });

  it("uses the session harness when there was no handoff", () => {
    const turn = [user("u", "go"), assistant("a", "done")];
    expect(harnessForTurn(turn, turn, "opencode")).toBe("opencode");
  });

  it("attributes a turn before a handoff to the outgoing provider", () => {
    const first = [user("u1", "go"), assistant("a1", "working")];
    const blocks: Block[] = [
      ...first,
      {
        id: "h",
        role: "handoff",
        text: "",
        handoff: { from: "opencode", to: "opencode", status: "ready" },
      },
      user("u2", "keep going"),
    ];
    expect(harnessForTurn(blocks, first, "opencode")).toBe("opencode");
  });

  it("attributes a turn after a handoff to the incoming provider", () => {
    const second = [user("u2", "keep going"), assistant("a2", "ok")];
    const blocks: Block[] = [
      user("u1", "go"),
      {
        id: "h",
        role: "handoff",
        text: "",
        handoff: { from: "opencode", to: "opencode", status: "ready" },
      },
      ...second,
    ];
    expect(harnessForTurn(blocks, second, "opencode")).toBe("opencode");
  });
});

describe("turn extracts", () => {
  it("reads the user request, report, and edited files", () => {
    const turn = [
      user("u", "fix the footer"),
      assistant("a1", "I'll patch UsageFooter."),
      edit("e", "/repo/src/chrome/UsageFooter.tsx"),
      { id: "p", role: "plan" as const, text: "## Plan\n\n- edit the chip" },
      assistant("a2", "Done."),
    ];
    expect(turnUserRequest(turn)).toBe("fix the footer");
    expect(turnReport(turn)).toBe(
      "I'll patch UsageFooter.\n\n## Plan\n\n- edit the chip\n\nDone.",
    );
    expect(turnEditedFiles(turn, "/repo")).toEqual([
      "src/chrome/UsageFooter.tsx",
    ]);
  });

  it("dedupes edited paths", () => {
    expect(
      turnEditedFiles(
        [edit("a", "src/App.tsx"), edit("b", "src/App.tsx")],
        "/repo",
      ),
    ).toEqual(["src/App.tsx"]);
  });
});

describe("secondOpinionTargets", () => {
  const installed = (id: HarnessId) => id === "opencode";
  const visible = (id: HarnessId) => id === "opencode";

  it("drops the provider that did the work", () => {
    expect(
      secondOpinionTargets("opencode", {
        installed,
        visible,
        probed: true,
      }),
    ).toEqual([]);
  });

  it("never hides the only provider from the menu", () => {
    expect(
      secondOpinionTargets("opencode", {
        installed: () => false,
        visible,
        probed: false,
      }),
    ).toEqual([]);
  });

  it("can include the current provider for choosing another model", () => {
    expect(
      secondOpinionTargets("opencode", {
        installed,
        visible,
        probed: true,
        includeCurrent: true,
      }),
    ).toEqual(["opencode"]);
  });
});

describe("buildSecondOpinionPrompt", () => {
  it("asks the next agent to review and names the files", () => {
    const prompt = buildSecondOpinionPrompt({
      from: "opencode",
      userRequest: "fix the footer",
      report: "Updated the usage chip.",
      files: ["src/chrome/UsageFooter.tsx"],
    });
    expect(prompt).toContain("OpenCode");
    expect(prompt).toContain("fix the footer");
    expect(prompt).toContain("Updated the usage chip.");
    expect(prompt).toContain("- src/chrome/UsageFooter.tsx");
    expect(prompt).toContain("Do not redo the task from scratch");
  });

  it("still builds a prompt when the turn left no summary or edits", () => {
    const prompt = buildSecondOpinionPrompt({
      from: "opencode",
      userRequest: "",
      report: "",
      files: [],
    });
    expect(prompt).toContain("OpenCode");
    expect(prompt).toContain("(no user message on this turn)");
    expect(prompt).toContain("(no written summary");
    expect(prompt).toContain("(none recorded on this turn)");
  });
});

describe("buildSecondOpinionCard", () => {
  it("keeps a short request and the file count", () => {
    expect(
      buildSecondOpinionCard({
        from: "opencode",
        to: "opencode",
        userRequest: "  fix the footer\nplease  ",
        files: ["a.ts", "b.ts"],
      }),
    ).toEqual({
      from: "opencode",
      to: "opencode",
      request: "fix the footer please",
      files: 2,
    });
  });

  it("omits empty request and file fields", () => {
    expect(
      buildSecondOpinionCard({
        from: "opencode",
        to: "opencode",
        userRequest: "   ",
        files: [],
      }),
    ).toEqual({ from: "opencode", to: "opencode" });
  });

  it("marks a split-pane continue as a handoff", () => {
    expect(
      buildSecondOpinionCard({
        from: "opencode",
        to: "opencode",
        userRequest: "fix the footer",
        files: ["a.ts"],
        kind: "handoff",
      }),
    ).toEqual({
      from: "opencode",
      to: "opencode",
      request: "fix the footer",
      files: 1,
      kind: "handoff",
    });
  });
});
