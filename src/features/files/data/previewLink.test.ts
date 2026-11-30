// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";

const openUrl = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("../../../platform/tauri/opener", () => ({ openUrl }));

import { openPreviewLink } from "./previewLink";

afterEach(() => {
  openUrl.mockReset();
});

describe("openPreviewLink", () => {
  it("hands the clicked link to the OS browser", () => {
    openPreviewLink("https://example.com/docs");

    expect(openUrl).toHaveBeenCalledWith("https://example.com/docs");
  });

  it("does not surface a failed open to the page", async () => {
    openUrl.mockRejectedValueOnce(new Error("no browser"));

    expect(() => openPreviewLink("https://example.com/docs")).not.toThrow();
    await Promise.resolve();
  });
});
