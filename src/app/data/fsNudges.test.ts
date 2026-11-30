// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { invalidateProjectFiles } from "../../features/files/model/fileIndex";
import { notifyDirsChanged } from "../../features/files/model/fileTree";
import {
  invalidateWatchedFiles,
  nudgeWatchedFiles,
} from "../../features/files/model/fileWatch";
import {
  captureSessionCheckpoint,
  notifyReviewChanged,
  prepareSessionCheckpoint,
} from "../../features/sessions/model/checkpoint";
import { notifyGitChanged } from "../../platform/tauri/fs";
import { nudgeOpenEditors, nudgeWorkspace, trackSessionEdits } from "./fsNudges";

vi.mock("../../integrations/harness/core/preview", () => ({
  isEditTool: (kind?: string) => kind === "edit",
}));

vi.mock("../../features/sessions/model/checkpoint", () => ({
  prepareSessionCheckpoint: vi.fn(() => Promise.resolve()),
  captureSessionCheckpoint: vi.fn(() => Promise.resolve()),
  notifyReviewChanged: vi.fn(),
}));

vi.mock("../../features/files/model/fileIndex", () => ({
  invalidateProjectFiles: vi.fn(),
}));

vi.mock("../../features/files/model/fileTree", () => ({
  notifyDirsChanged: vi.fn(),
}));

vi.mock("../../features/files/model/fileWatch", () => ({
  invalidateWatchedFiles: vi.fn(),
  nudgeWatchedFiles: vi.fn(),
}));

vi.mock("../../platform/tauri/fs", () => ({
  notifyGitChanged: vi.fn(),
}));

const prepare = vi.mocked(prepareSessionCheckpoint);
const capture = vi.mocked(captureSessionCheckpoint);
const review = vi.mocked(notifyReviewChanged);
const invalidateProject = vi.mocked(invalidateProjectFiles);
const dirs = vi.mocked(notifyDirsChanged);
const invalidateFiles = vi.mocked(invalidateWatchedFiles);
const nudgeFiles = vi.mocked(nudgeWatchedFiles);
const git = vi.mocked(notifyGitChanged);

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("trackSessionEdits", () => {
  it("prepares checkpoints while an edit starts", () => {
    trackSessionEdits("s1", "/repo", {
      type: "tool.started",
      callId: "1",
      title: "Edit",
      kind: "edit",
      paths: ["a.ts", "a.ts"],
    });
    expect(prepare).toHaveBeenCalledWith("s1", "/repo", ["a.ts"]);
    expect(capture).not.toHaveBeenCalled();
  });

  it("captures and notifies when the edit settles", async () => {
    trackSessionEdits("s1", "/repo", {
      type: "tool.updated",
      callId: "1",
      title: "Edit",
      kind: "edit",
      status: "completed",
      paths: ["a.ts"],
    });
    expect(capture).toHaveBeenCalledWith("s1", "/repo", ["a.ts"]);
    await vi.waitFor(() => expect(review).toHaveBeenCalledWith("s1"));
  });

  it("ignores non-edit tools and the home sentinel", () => {
    trackSessionEdits("s1", "/repo", {
      type: "tool.started",
      callId: "1",
      title: "Read",
      kind: "read",
    });
    trackSessionEdits("s1", "~", {
      type: "tool.started",
      callId: "2",
      title: "Edit",
      kind: "edit",
      paths: ["a.ts"],
    });
    expect(prepare).not.toHaveBeenCalled();
  });
});

describe("nudgeWorkspace", () => {
  it("invalidates project files and directories", () => {
    nudgeWorkspace("/repo");
    expect(invalidateProject).toHaveBeenCalledWith("/repo");
    expect(dirs).toHaveBeenCalled();
  });
});

describe("nudgeOpenEditors", () => {
  it("reloads shell output, files and source control after a command", () => {
    vi.useFakeTimers();
    nudgeOpenEditors(
      {
        type: "tool.updated",
        callId: "1",
        title: "Run",
        kind: "execute",
        status: "completed",
        preview: { kind: "shell" },
      },
      "/repo",
    );
    expect(nudgeFiles).toHaveBeenCalledTimes(1);
    expect(git).toHaveBeenCalled();
    expect(invalidateProject).toHaveBeenCalledWith("/repo");
    vi.runAllTimers();
    expect(nudgeFiles).toHaveBeenCalledTimes(2);
  });

  it("invalidates the exact file after a completed edit", () => {
    vi.useFakeTimers();
    nudgeOpenEditors(
      {
        type: "tool.updated",
        callId: "2",
        title: "Edit",
        kind: "edit",
        status: "completed",
        paths: ["/repo/a.ts"],
      },
      "/repo",
    );
    expect(invalidateFiles).toHaveBeenCalledWith(["/repo/a.ts"]);
    expect(nudgeFiles).not.toHaveBeenCalled();
    vi.advanceTimersByTime(150);
    expect(nudgeFiles).toHaveBeenCalledWith(["/repo/a.ts"]);
  });
});
