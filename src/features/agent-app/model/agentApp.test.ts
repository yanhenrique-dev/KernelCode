// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { newSession } from "../../sessions/model/session";
import {
  canAccessAgentAppProject,
  handleAgentApp,
  notePreview,
  type AgentAppHost,
} from "./agentApp";

describe("notePreview", () => {
  it("keeps two body paragraphs and collapses whitespace", () => {
    const body = "\n  First   paragraph.  \n\n\nSecond paragraph.\n\nThird.\n";
    expect(notePreview(body)).toBe("First paragraph.\n\nSecond paragraph.");
  });

  it("drops empty paragraphs before counting", () => {
    expect(notePreview("\n\n\nOnly paragraph\n\n")).toBe("Only paragraph");
  });

  it("caps the preview at 400 characters", () => {
    const body = "x".repeat(600);
    expect(notePreview(body)).toBe("x".repeat(400));
  });
});

describe("canAccessAgentAppProject", () => {
  const source = newSession("opencode", "/tmp/workspace", "model");

  it("matches the session project", () => {
    expect(canAccessAgentAppProject(source, "/tmp/workspace")).toBe(true);
    expect(canAccessAgentAppProject(source, "/tmp/elsewhere")).toBe(false);
  });

  it("matches a Mono project separately from the chat cwd", () => {
    const monoProjects = ["/tmp/one", "/tmp/two/"];
    expect(
      canAccessAgentAppProject(source, "/tmp/two", monoProjects),
    ).toBe(true);
    expect(
      canAccessAgentAppProject(source, "/tmp/workspace", monoProjects),
    ).toBe(false);
  });
});

describe("card posting", () => {
  it("rejects a card from a session that is not a Mono", async () => {
    const source = newSession("opencode", "/tmp/workspace", "model");
    const host = {
      isMono: () => false,
      postCard: () => undefined,
    } as unknown as AgentAppHost;

    await expect(
      handleAgentApp(source, "req-1", "chat.card", { type: "note" }, host),
    ).rejects.toThrow("Only a Mono can put cards in its chat");
  });
});
