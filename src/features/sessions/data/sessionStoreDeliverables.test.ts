import { describe, expect, it } from "vitest";
import { sanitizeSessionForPersist } from "./sessionStore";
import { newSession } from "../model/session";
import type { Block } from "../model/session";

function savedBlocks(blocks: Block[]): Block[] {
  const session = { ...newSession("opencode", "/tmp/project"), blocks };
  const saved = sanitizeSessionForPersist(session);
  return saved.blocks as Block[];
}

describe("pinned deliverables survive a save/reload", () => {
  it("keeps the files of a user turn", () => {
    const [block] = savedBlocks([
      {
        id: "u1",
        role: "user",
        text: "Generate the report.",
        deliverables: [{ path: "/tmp/project/out/report.md", name: "report.md" }],
      },
    ]);

    expect(block.deliverables).toEqual([
      { path: "/tmp/project/out/report.md", name: "report.md" },
    ]);
  });

  it("drops blank paths and duplicates, and names an unnamed file", () => {
    const [block] = savedBlocks([
      {
        id: "u1",
        role: "user",
        text: "Generate the data.",
        deliverables: [
          { path: "/tmp/project/out/data.csv", name: "" },
          { path: "  ", name: "" },
          { path: "/tmp/project/out/data.csv", name: "data.csv" },
        ],
      },
    ]);

    expect(block.deliverables).toEqual([
      { path: "/tmp/project/out/data.csv", name: "data.csv" },
    ]);
  });

  it("does not attach them to an assistant block", () => {
    const [block] = savedBlocks([
      {
        id: "a1",
        role: "assistant",
        text: "Done.",
        deliverables: [{ path: "/tmp/project/out/report.md", name: "report.md" }],
      },
    ]);

    expect(block.deliverables).toBeUndefined();
  });

  it("leaves the field out when nothing was pinned", () => {
    const [block] = savedBlocks([{ id: "u1", role: "user", text: "Hi." }]);

    expect("deliverables" in block).toBe(false);
  });
});
