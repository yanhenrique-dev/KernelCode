import { beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("../../../platform/tauri/invoke", () => ({ invoke }));
vi.mock("../../../platform/tauri/fs", () => ({
  subscribeGitChanged: () => () => {},
}));

import { sessionReviewCache } from "./sessionReviewCache";

beforeEach(() => {
  invoke.mockReset();
});

describe("sessionReviewCache", () => {
  it("carries the backend's stale review instead of an error", async () => {
    invoke.mockResolvedValue({ files: [], stale: true });
    await sessionReviewCache.refresh("session-1", "/repo");
    const snapshot = sessionReviewCache.getSnapshot("session-1", "/repo");
    expect(snapshot.stale).toBe(true);
    expect(snapshot.error).toBeNull();
  });

  it("leaves a healthy review usable", async () => {
    invoke.mockResolvedValue({
      files: [
        {
          path: "/repo/a.ts",
          relative: "a.ts",
          status: "modified",
          additions: 2,
          deletions: 1,
          exact: true,
          undoable: true,
        },
      ],
    });
    await sessionReviewCache.refresh("session-2", "/repo");
    const snapshot = sessionReviewCache.getSnapshot("session-2", "/repo");
    expect(snapshot.stale).toBe(false);
    expect(snapshot.interrupted).toBe(false);
    expect(snapshot.files).toHaveLength(1);
  });

  it("keeps a real failure on the error path", async () => {
    invoke.mockRejectedValue(new Error("boom"));
    await sessionReviewCache.refresh("session-3", "/repo");
    const snapshot = sessionReviewCache.getSnapshot("session-3", "/repo");
    expect(snapshot.stale).toBe(false);
    expect(snapshot.error).toBe("boom");
  });
});
