import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import {
  cancelProjectSearch,
  editorPathsEqual,
  normalizeEditorPath,
  searchProject,
} from "./search";
import {
  cancelSessionSearch,
  searchSessions,
} from "../../sessions/data/sessionStore";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
}));

let setRemoteCommandRunner: typeof import("../../../platform/tauri/fs").setRemoteCommandRunner;

beforeAll(async () => {
  ({ setRemoteCommandRunner } = await import("../../../platform/tauri/fs"));
});

describe("project search cancellation", () => {
  beforeEach(() => {
    vi.mocked(invoke).mockReset();
  });

  it("passes the owner id with search and cancel commands", async () => {
    const options = {
      cwd: "/repo",
      query: "needle",
      searchId: "search-7",
    };
    vi.mocked(invoke).mockResolvedValueOnce({ matches: [], truncated: false });
    vi.mocked(invoke).mockResolvedValueOnce(undefined);

    await searchProject(options);
    await cancelProjectSearch(options.cwd, options.searchId);

    expect(invoke).toHaveBeenNthCalledWith(1, "search_project", { options });
    expect(invoke).toHaveBeenNthCalledWith(2, "cancel_project_search", {
      cwd: "/repo",
      searchId: "search-7",
    });
  });

  it("passes the owner id with session search and cancel commands", async () => {
    vi.mocked(invoke).mockResolvedValueOnce({ hits: [], truncated: false });
    vi.mocked(invoke).mockResolvedValueOnce(undefined);

    await searchSessions({ query: "needle", searchOwner: "owner-1" });
    await cancelSessionSearch("owner-1");

    expect(invoke).toHaveBeenNthCalledWith(1, "session_search", {
      options: { query: "needle", searchOwner: "owner-1" },
    });
    expect(invoke).toHaveBeenNthCalledWith(2, "cancel_session_search", {
      searchOwner: "owner-1",
    });
  });

  it("does not send remote cancellation to this computer", async () => {
    await cancelProjectSearch("remote://env/home/me/repo", "remote-search");
    expect(invoke).not.toHaveBeenCalled();
  });
});

describe("remote project search", () => {
  afterEach(() => {
    // A stale runner would leak into the next test and hide a local fallback.
    setRemoteCommandRunner(async () => {
      throw new Error("unexpected remote command");
    });
  });

  it("routes a remote search to its owner instead of local IPC", async () => {
    vi.mocked(invoke).mockReset();
    const remoteRun = vi.fn(async () => ({ matches: [], truncated: false }));
    setRemoteCommandRunner(remoteRun);
    const options = {
      cwd: "remote://env/home/me/repo",
      query: "needle",
      searchId: "remote-search-9",
    };

    await searchProject(options);

    expect(remoteRun).toHaveBeenCalledWith("search_project", { options });
    expect(invoke).not.toHaveBeenCalled();
  });
});

describe("editor path helpers", () => {
  it.each([
    ["/repo/", "/repo"],
    ["/repo///", "/repo"],
    ["C:\\repo\\", "C:/repo"],
    ["/", "/"],
    ["", ""],
  ])("normalizes %s to %s", (input, expected) => {
    expect(normalizeEditorPath(input)).toBe(expected);
  });

  it.each([
    ["/repo/", "/repo", true],
    ["C:\\repo", "c:/repo", true],
    ["//Server/Share/", "//server/share", true],
    ["/repo", "/other", false],
  ])("compares %s and %s as %s", (a, b, expected) => {
    expect(editorPathsEqual(a, b)).toBe(expected);
  });
});
