// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";

const invoke = vi.hoisted(() => vi.fn(async (_command: string, _args?: Record<string, unknown>): Promise<unknown> => undefined));
vi.mock("@tauri-apps/api/core", async (original) => ({
  ...(await original<typeof import("@tauri-apps/api/core")>()),
  invoke,
}));

import { prepareHtmlPreview, releaseHtmlPreview } from "./htmlPreviewFrame";

afterEach(() => {
  invoke.mockReset();
});

describe("html preview frame", () => {
  it("registers the editor buffer and returns the frame URL", async () => {
    invoke.mockResolvedValueOnce({
      token: "abc",
      url: "monofile://localhost/abc/page.html",
    });

    const prepared = await prepareHtmlPreview("/repo/page.html", "<h1>oi</h1>");

    expect(invoke).toHaveBeenCalledWith("file_preview_prepare", {
      path: "/repo/page.html",
      body: "<h1>oi</h1>",
    });
    expect(prepared).toEqual({
      token: "abc",
      url: "monofile://localhost/abc/page.html",
    });
  });

  it("releases a preview without surfacing a failure", () => {
    invoke.mockRejectedValueOnce(new Error("already gone"));

    expect(() => releaseHtmlPreview("abc")).not.toThrow();
    expect(invoke).toHaveBeenCalledWith("file_preview_release", {
      token: "abc",
    });
  });
});
