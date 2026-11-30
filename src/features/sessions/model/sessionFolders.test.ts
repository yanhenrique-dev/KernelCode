import { describe, expect, it } from "vitest";
import type { SessionSummary } from "../data/sessionStore";
import {
  addSessionToFolder,
  buildSessionList,
  createFolderWithSessions,
  dissolveFolder,
  folderContaining,
  mergeFolderSessionSummaries,
  placeSessionInFolder,
  removeSessionFromFolder,
  renameFolder,
  sessionListNavigationIds,
  ungroupedSessions,
  uniqueFolderName,
  type SessionFolder,
} from "./sessionFolders";

function summary(
  id: string,
  overrides: Partial<SessionSummary> = {},
): SessionSummary {
  return {
    id,
    cwd: "/tmp/project",
    harness: "opencode",
    model: "model",
    runtimeMode: "full-access",
    title: id,
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  };
}

function folder(
  id: string,
  sessionIds: string[],
  overrides: Partial<SessionFolder> = {},
): SessionFolder {
  return { id, name: id, sessionIds, collapsed: false, ...overrides };
}

describe("folder lookup and names", () => {
  it("finds the folder that owns a session", () => {
    const folders = [folder("a", ["s1"]), folder("b", ["s2"])];
    expect(folderContaining(folders, "s2")?.id).toBe("b");
    expect(folderContaining(folders, "missing")).toBeUndefined();
  });

  it("numbers a duplicate folder name", () => {
    const folders = [folder("a", [], { name: "Work" })];
    expect(uniqueFolderName(folders, "Work")).toBe("Work 2");
    expect(uniqueFolderName(folders, "Other")).toBe("Other");
  });
});

describe("session membership", () => {
  const sessions = [summary("s1"), summary("s2"), summary("s3")];

  it("returns only sessions outside every folder", () => {
    const folders = [folder("a", ["s1"]), folder("b", ["s3"])];
    expect(ungroupedSessions(sessions, folders)).toEqual([
      sessions[1],
    ]);
  });

  it("adds open tabs that belong to a folder but are missing from history", () => {
    const folders = [folder("a", ["s2", "s4"])];
    const open = [summary("s4"), summary("s5")];
    expect(mergeFolderSessionSummaries(sessions, open, folders)).toEqual([
      ...sessions,
      open[0],
    ]);
  });

  it("moves a session between folders and drops an empty source", () => {
    const folders = [folder("a", ["s1"]), folder("b", ["s2"])];
    const next = addSessionToFolder(folders, "b", "s1");
    expect(next).toEqual([
      folder("b", ["s2", "s1"]),
    ]);
  });

  it("returns the same list when the session is already there", () => {
    const folders = [folder("a", ["s1"])];
    expect(addSessionToFolder(folders, "a", "s1")).toBe(folders);
    expect(addSessionToFolder(folders, "missing", "s1")).toBe(folders);
  });

  it("removes a session and drops the folder when it becomes empty", () => {
    const folders = [folder("a", ["s1"])];
    expect(removeSessionFromFolder(folders, "s1")).toEqual([]);
    expect(removeSessionFromFolder(folders, "missing")).toBe(folders);
  });

  it("creates a folder and removes the sessions from the previous one", () => {
    const folders = [folder("a", ["s1", "s2"])];
    const created = createFolderWithSessions(folders, ["s2"], "Sprint");
    expect(created.folders[0]).toMatchObject({
      name: "Sprint",
      sessionIds: ["s2"],
    });
    expect(created.folders[1]).toEqual(folder("a", ["s1"]));
  });

  it("does nothing for an empty session list", () => {
    const folders = [folder("a", ["s1"])];
    expect(createFolderWithSessions(folders, [])).toEqual({
      folders,
      id: "",
    });
  });

  it("renames and dissolves folders without touching unknown ids", () => {
    const folders = [folder("a", ["s1"], { name: "Old" })];
    expect(renameFolder(folders, "a", " New ")[0].name).toBe("New");
    expect(renameFolder(folders, "a", "  ")).toBe(folders);
    expect(dissolveFolder(folders, "missing")).toBe(folders);
    expect(dissolveFolder(folders, "a")).toEqual([]);
  });
});

describe("session list order", () => {
  const visible = [
    summary("reminder"),
    summary("folder-1"),
    summary("pinned-1", { pinned: true }),
    summary("loose"),
  ];
  const folders = [folder("f", ["folder-1"])];
  const ungrouped = [visible[2], visible[3]];

  it("puts reminders, folders, pins and loose sessions in that order", () => {
    const entries = buildSessionList(
      visible,
      folders,
      ungrouped,
      false,
      { sessionIds: ["reminder"], collapsed: false },
    );
    expect(entries.map((entry) => entry.kind)).toEqual([
      "reminders",
      "folder",
      "pinned",
      "session",
    ]);
  });

  it("honors the collapsed state of the reminder and pinned groups", () => {
    const entries = buildSessionList(
      visible,
      folders,
      ungrouped,
      true,
      { sessionIds: ["reminder"], collapsed: true },
    );
    expect(entries[0]).toMatchObject({ kind: "reminders", collapsed: true });
    expect(entries[2]).toMatchObject({ kind: "pinned", collapsed: true });
  });

  it("skips an empty folder", () => {
    const entries = buildSessionList(
      [],
      [folder("empty", ["missing"])],
      [],
    );
    expect(entries).toEqual([]);
  });
});

describe("keyboard navigation", () => {
  const entries = buildSessionList(
    [
      summary("folder-1"),
      summary("pinned-1", { pinned: true }),
      summary("loose"),
    ],
    [folder("f", ["folder-1"])],
    [summary("pinned-1", { pinned: true }), summary("loose")],
    false,
  );

  it("walks every visible session", () => {
    expect(sessionListNavigationIds(entries, false)).toEqual([
      "folder-1",
      "pinned-1",
      "loose",
    ]);
  });

  it("can expand collapsed groups", () => {
    const collapsed = buildSessionList(
      [summary("folder-1"), summary("pinned-1", { pinned: true })],
      [folder("f", ["folder-1"], { collapsed: true })],
      [summary("pinned-1", { pinned: true })],
      true,
    );
    expect(sessionListNavigationIds(collapsed, false)).toEqual([]);
    expect(sessionListNavigationIds(collapsed, true)).toEqual([
      "folder-1",
      "pinned-1",
    ]);
  });
});

describe("placing sessions", () => {
  it("moves a session into an existing folder and expands it", () => {
    const folders = [folder("a", ["s1"], { collapsed: true })];
    const next = placeSessionInFolder(folders, "s2", {
      kind: "existing",
      folderId: "a",
    });
    expect(next).toEqual([folder("a", ["s1", "s2"])]);
  });

  it("creates a named folder for a session", () => {
    const next = placeSessionInFolder([], "s1", {
      kind: "new",
      name: "  Sprint  ",
    });
    expect(next[0]).toMatchObject({ name: "Sprint", sessionIds: ["s1"] });
  });

  it("ignores an empty new folder name", () => {
    const folders = [folder("a", ["s1"])];
    expect(
      placeSessionInFolder(folders, "s2", { kind: "new", name: "  " }),
    ).toBe(folders);
  });

  it("keeps the default folder name unique", () => {
    const folders = [folder("a", ["other"], { name: "New folder" })];
    const created = createFolderWithSessions(folders, ["s1"]);
    expect(created.folders[0].name).toBe("New folder 2");
  });
});

describe("empty merge paths", () => {
  const visible = [summary("s1")];

  it("returns the visible list when there is nothing to merge", () => {
    expect(mergeFolderSessionSummaries(visible, [], [folder("a", ["s1"])]))
      .toBe(visible);
    expect(
      mergeFolderSessionSummaries(visible, [summary("s2")], []),
    ).toBe(visible);
  });

  it("does not duplicate a session already in history", () => {
    const extra = summary("s1");
    expect(
      mergeFolderSessionSummaries(visible, [extra], [folder("a", ["s1"])]),
    ).toBe(visible);
  });

  it("skips reminder ids that are not visible", () => {
    const entries = buildSessionList(
      visible,
      [],
      visible,
      false,
      { sessionIds: ["missing"], collapsed: false },
    );
    expect(entries).toEqual([{ kind: "session", session: visible[0] }]);
  });

  it("walks reminder entries only when expanded", () => {
    const entries = buildSessionList(
      visible,
      [],
      [],
      false,
      { sessionIds: ["s1"], collapsed: true },
    );
    expect(sessionListNavigationIds(entries, false)).toEqual([]);
    expect(sessionListNavigationIds(entries, true)).toEqual(["s1"]);
  });
});
