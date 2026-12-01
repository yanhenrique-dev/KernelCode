// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const bridge = vi.hoisted(() => ({
  gitLocateFiles: vi.fn(),
  sessionCheckpointStatus: vi.fn(),
}));

vi.mock("../../../platform/tauri/fs", () => ({
  gitLocateFiles: bridge.gitLocateFiles,
  subscribeGitChanged: () => () => {},
}));
vi.mock("../../sessions/model/checkpoint", () => ({
  sessionCheckpointStatus: bridge.sessionCheckpointStatus,
  subscribeReviewChanged: () => () => {},
}));

import {
  useMonoChangesViewProjects,
  type ListWorktrees,
} from "./MonoChangesViewProjects";

type File = {
  path: string;
  relative: string;
  status: string;
  additions: number;
  deletions: number;
  exact: boolean;
  undoable: boolean;
};

function file(path: string): File {
  return {
    path,
    relative: path.split("/").pop() ?? path,
    status: "modified",
    additions: 1,
    deletions: 0,
    exact: true,
    undoable: true,
  };
}

let container: HTMLDivElement;
let root: Root;
let latest: ReturnType<typeof useMonoChangesViewProjects>;
let sessionCount = 0;

function Probe({
  sessionId,
  attached,
  listWorktrees,
}: {
  sessionId: string;
  attached: readonly string[];
  listWorktrees: ListWorktrees;
}) {
  latest = useMonoChangesViewProjects(
    sessionId,
    "/home",
    attached,
    listWorktrees,
  );
  return null;
}

async function render(
  sessionId: string,
  listWorktrees: ListWorktrees,
  attached: readonly string[] = [],
) {
  await act(async () =>
    root.render(
      createElement(Probe, { sessionId, attached, listWorktrees }),
    ),
  );
}

function worktrees(): ListWorktrees {
  return async (cwd: string) => ({
    worktrees: [
      { path: cwd === "/home/b" ? "/home/project" : cwd, isMain: true },
    ],
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("useMonoChangesViewProjects", () => {
  it("groups changed files by checkout and keeps the outside ones apart", async () => {
    const sessionId = `group-${++sessionCount}`;
    const files = [
      file("/home/a/one.txt"),
      file("/home/a/two.txt"),
      file("/home/b/three.txt"),
      file("/outside/four.txt"),
    ];
    bridge.sessionCheckpointStatus.mockResolvedValue({ files });
    bridge.gitLocateFiles.mockResolvedValue([
      { root: "/home/a", relative: "one.txt" },
      { root: "/home/a", relative: "two.txt" },
      { root: "/home/b", relative: "three.txt" },
      null,
    ]);

    await render(sessionId, worktrees());

    expect(latest.loaded).toBe(true);
    expect(latest.error).toBeNull();
    expect(latest.projects).toEqual([
      {
        root: "/home/a",
        main: "/home/a",
        files: [
          { file: files[0], relative: "one.txt" },
          { file: files[1], relative: "two.txt" },
        ],
      },
      {
        root: "/home/b",
        main: "/home/project",
        files: [{ file: files[2], relative: "three.txt" }],
      },
    ]);
    expect(latest.outside).toEqual(["/outside/four.txt"]);
    expect(bridge.gitLocateFiles).toHaveBeenCalledWith([
      ...files.map((item) => item.path),
    ]);
  });

  it("serves the cached grouping while a reopened session refreshes", async () => {
    const sessionId = `cache-${++sessionCount}`;
    const files = [file("/home/a/one.txt")];
    bridge.sessionCheckpointStatus.mockResolvedValue({ files });
    bridge.gitLocateFiles.mockResolvedValue([
      { root: "/home/a", relative: "one.txt" },
    ]);
    await render(sessionId, worktrees());
    expect(latest.projects).toHaveLength(1);

    await act(async () => root.unmount());
    root = createRoot(container);
    bridge.sessionCheckpointStatus.mockReturnValue(new Promise(() => {}));
    bridge.gitLocateFiles.mockReturnValue(new Promise(() => {}));
    await render(sessionId, worktrees());

    expect(latest.loaded).toBe(true);
    expect(latest.projects.map((project) => project.root)).toEqual(["/home/a"]);
    expect(latest.projects[0].files).toHaveLength(1);
  });
});
