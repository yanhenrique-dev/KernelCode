import { describe, expect, it } from "vitest";
import { newSession } from "../../sessions/model/session";
import type { Note } from "../../notes";
import { handleAgentApp, type AgentAppHost } from "./agentApp";

const source = newSession("opencode", "/tmp/project");

function note(id: string, sourceCwd?: string, body = "body"): Note {
  return {
    id,
    slug: id,
    title: id,
    body,
    tags: [],
    sourceCwd,
    slugPending: false,
    createdAt: 1,
    updatedAt: 2,
  };
}

function hostWith(notes: Note[]): AgentAppHost {
  return {
    notes: async () => notes,
    note: async (id: string) => notes.find((entry) => entry.id === id) ?? null,
  } as unknown as AgentAppHost;
}

type ListedNote = {
  id: string;
  slug: string;
  preview: string;
  updatedAt: number;
};
type ReadNote = { body: string; truncated: boolean };

describe("agent notes scope", () => {
  it("lists only this project's notes and notes without a project", async () => {
    const host = hostWith([
      note("mine", "/tmp/project/"),
      note("global"),
      note("other", "/tmp/elsewhere"),
    ]);
    const result = (await handleAgentApp(
      source,
      "req",
      "notes.list",
      {},
      host,
    )) as { total: number; notes: ListedNote[] };

    expect(result.total).toBe(2);
    expect(result.notes.map((entry) => entry.id)).toEqual(["mine", "global"]);
    expect(result.notes[0]).toMatchObject({
      slug: "mine",
      preview: "body",
      updatedAt: 2,
    });
  });

  it("reads a note in scope and truncates a large body", async () => {
    const host = hostWith([note("mine", "/tmp/project", "x".repeat(40_000))]);
    const result = (await handleAgentApp(
      source,
      "req",
      "notes.read",
      { id: "mine" },
      host,
    )) as ReadNote;

    expect(result.truncated).toBe(true);
    expect(result.body.startsWith("x".repeat(32_000))).toBe(true);
    expect(result.body).toContain("truncated");
    expect(result.body.length).toBeLessThan(33_000);
  });

  it("denies reading a note from another project", async () => {
    const host = hostWith([note("other", "/tmp/elsewhere")]);
    await expect(
      handleAgentApp(source, "req", "notes.read", { id: "other" }, host),
    ).rejects.toThrow("Note was not found");
  });
});
