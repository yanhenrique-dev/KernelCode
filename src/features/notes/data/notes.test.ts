import { afterEach, describe, expect, it, vi } from "vitest";
import {
  appendNoteReference,
  composeNoteMessage,
  invalidateNotes,
  injectNotePrompt,
  isNoteMentionPath,
  loadNotes,
  noteCardMeta,
  noteMentionLabel,
  notePreview,
  noteSourceProject,
  noteSlugsInText,
  notesAsProjectFiles,
  normalizeNoteTags,
  noteTitle,
  peekNotes,
  rankNoteFiles,
  upsertNote,
  type Note,
} from "./notes";

const invokeMock = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", async (original) => ({
  ...(await original<typeof import("@tauri-apps/api/core")>()),
  invoke: invokeMock,
}));

afterEach(() => {
  invokeMock.mockReset();
  invalidateNotes();
});

function note(
  partial: Partial<Note> & Pick<Note, "id" | "slug" | "title">,
): Note {
  return {
    body: "",
    tags: [],
    slugPending: false,
    createdAt: 1,
    updatedAt: 1,
    ...partial,
  };
}

describe("noteTitle", () => {
  it("uses the first heading", () => {
    expect(noteTitle("intro\n# Auth approach\n\nbody")).toBe("Auth approach");
  });

  it("falls back to the first prose line", () => {
    expect(noteTitle("Ship the notes overlay first.")).toBe(
      "Ship the notes overlay first.",
    );
  });

  it("returns Untitled when empty", () => {
    expect(noteTitle("   \n```\ncode\n```\n")).toBe("Untitled");
  });
});

describe("normalizeNoteTags", () => {
  it("normalizes, deduplicates, and drops empty tags", () => {
    expect(
      normalizeNoteTags([" Ideas ", "#Project Docs", "ideas", "###"]),
    ).toEqual(["ideas", "project-docs"]);
  });

  it("caps the tag count and the length of each tag", () => {
    const tags = normalizeNoteTags([
      "x".repeat(80),
      ...Array.from({ length: 25 }, (_, index) => `#tag-${index}`),
    ]);
    expect(tags).toHaveLength(20);
    expect(tags[0]).toBe("x".repeat(48));
    expect(tags.at(-1)).toBe("tag-18");
  });
});

describe("notePreview", () => {
  it("skips the title heading", () => {
    expect(notePreview("# Auth\n\nKeep it global.", "Auth")).toBe(
      "Keep it global.",
    );
  });
});

describe("noteSourceProject", () => {
  it("uses the folder name", () => {
    expect(noteSourceProject("/Users/me/code/agent-terminal")).toBe(
      "agent-terminal",
    );
  });

  it("returns null when there is no project", () => {
    expect(noteSourceProject(undefined)).toBeNull();
    expect(noteSourceProject("~")).toBeNull();
    expect(noteSourceProject("/")).toBeNull();
  });
});

describe("note mentions", () => {
  it("collects unique @note/slug tokens", () => {
    expect(
      noteSlugsInText("See @note/auth and @note/auth plus @note/plan-2."),
    ).toEqual(["auth", "plan-2"]);
  });

  it("injects referenced bodies after the prompt", () => {
    expect(
      injectNotePrompt("Use this.", [
        note({
          id: "n1",
          slug: "auth",
          title: "Auth",
          body: "Use a cookie.",
        }),
      ]),
    ).toBe('Use this.\n\n---\nReferenced note "Auth":\n\nUse a cookie.');
  });

  it("maps notes to mention files", () => {
    const files = notesAsProjectFiles([
      note({ id: "abc", slug: "auth", title: "Auth" }),
    ]);
    expect(files[0]).toEqual({
      name: "Auth",
      path: "note:abc",
      relative: "note/auth",
    });
    expect(isNoteMentionPath(files[0]!.path)).toBe(true);
    expect(
      noteMentionLabel(note({ id: "abc", slug: "auth", title: "Auth" })),
    ).toBe("note/auth");
  });
});

describe("composeNoteMessage", () => {
  const card = {
    id: "n1",
    slug: "auth",
    title: "Auth",
    body: "Use a cookie.",
  };

  it("sends a lead-in plus the note when the textarea is empty", () => {
    expect(composeNoteMessage(card, "  ")).toBe(
      'Use this note.\n\n---\nReferenced note "Auth":\n\nUse a cookie.',
    );
  });

  it("keeps the user's message and appends the note", () => {
    expect(composeNoteMessage(card, "Start with the cookie.")).toBe(
      'Start with the cookie.\n\n---\nReferenced note "Auth":\n\nUse a cookie.',
    );
  });

  it("passes the draft through when there is no card", () => {
    expect(composeNoteMessage(undefined, " hello ")).toBe("hello");
  });
});

describe("noteCardMeta", () => {
  it("drops the body so the thread chip can persist without the prompt dump", () => {
    expect(
      noteCardMeta({
        id: "n1",
        slug: "overview",
        title: "Overview",
        body: "long secret body",
        sourceCwd: "/tmp/project",
      }),
    ).toEqual({
      id: "n1",
      slug: "overview",
      title: "Overview",
      sourceCwd: "/tmp/project",
    });
  });
});

describe("appendNoteReference", () => {
  it("separates from existing draft text", () => {
    expect(appendNoteReference("hello", "Auth", "Use a cookie.")).toBe(
      "hello\n\nNote: Auth\n\nUse a cookie.\n\n",
    );
    expect(appendNoteReference("", "Auth", "Use a cookie.")).toBe(
      "Note: Auth\n\nUse a cookie.\n\n",
    );
  });
});

describe("rankNoteFiles", () => {
  const notes = [
    note({ id: "a", slug: "alpha", title: "Alpha", updatedAt: 2 }),
    note({ id: "b", slug: "beta", title: "Beta plan", updatedAt: 3 }),
  ];

  it("keeps recency order without a query", () => {
    expect(rankNoteFiles(notes, "").map((file) => file.path)).toEqual([
      "note:b",
      "note:a",
    ]);
  });

  it("respects the requested result limit", () => {
    expect(rankNoteFiles(notes, "", 1).map((file) => file.path)).toEqual([
      "note:b",
    ]);
  });

  it("fuzzy-matches titles", () => {
    expect(rankNoteFiles(notes, "plan").map((file) => file.path)).toEqual([
      "note:b",
    ]);
  });

  it("fuzzy-matches tags", () => {
    const tagged = [
      note({
        id: "a",
        slug: "reference",
        title: "Reference",
        tags: ["important-links"],
      }),
    ];
    expect(rankNoteFiles(tagged, "important").map((file) => file.path)).toEqual(
      ["note:a"],
    );
  });
});

describe("noteMentionLabel", () => {
  it("prefixes the slug", () => {
    expect(
      noteMentionLabel(note({ id: "n", slug: "auth", title: "Auth" })),
    ).toBe("note/auth");
  });
});

describe("loadNotes cache coherence", () => {
  it("does not let a stale read overwrite notes saved while it was in flight", async () => {
    const saved = note({ id: "new", slug: "new", title: "New", body: "Fresh" });
    let finishStale!: (notes: Note[]) => void;
    const staleRead = new Promise<Note[]>((resolve) => {
      finishStale = resolve;
    });
    invokeMock.mockImplementation((command: string) => {
      if (command === "notes_list") return staleRead;
      if (command === "notes_upsert") return Promise.resolve(saved);
      return Promise.resolve(undefined);
    });

    const stale = loadNotes();
    await upsertNote({
      id: saved.id,
      title: saved.title,
      body: saved.body,
      tags: [],
    });

    invokeMock.mockImplementation((command: string) =>
      command === "notes_list"
        ? Promise.resolve([saved])
        : Promise.resolve(undefined),
    );
    await loadNotes(true);

    finishStale([note({ id: "old", slug: "old", title: "Old" })]);
    await stale;

    expect(peekNotes()?.map((item) => item.id)).toEqual(["new"]);
  });
});
