import { afterEach, describe, expect, it, vi } from "vitest";

import { renameHarnessProviderSession } from "../../integrations/harness";
import { renameProviderSessionQuietly } from "./providerSessionRename";

vi.mock("../../integrations/harness", () => ({
  renameHarnessProviderSession: vi.fn(() => Promise.resolve()),
}));

const rename = vi.mocked(renameHarnessProviderSession);

afterEach(() => {
  rename.mockClear();
  vi.restoreAllMocks();
});

describe("renameProviderSessionQuietly", () => {
  it("does nothing without a provider session id", () => {
    renameProviderSessionQuietly({
      sessionId: "s1",
      harness: "opencode",
      cwd: "/repo",
      title: "New title",
    });
    expect(rename).not.toHaveBeenCalled();
  });

  it("mirrors the rename with the provider session id", () => {
    renameProviderSessionQuietly({
      sessionId: "s1",
      harness: "opencode",
      cwd: "/repo",
      providerSessionId: "p1",
      title: "New title",
    });
    expect(rename).toHaveBeenCalledWith("opencode", {
      sessionId: "s1",
      providerSessionId: "p1",
      cwd: "/repo",
      title: "New title",
    });
  });

  it("swallows provider failures", async () => {
    const debug = vi.spyOn(console, "debug").mockImplementation(() => {});
    rename.mockRejectedValueOnce(new Error("offline"));
    renameProviderSessionQuietly({
      sessionId: "s1",
      harness: "opencode",
      cwd: "/repo",
      providerSessionId: "p1",
      title: "New title",
    });
    await vi.waitFor(() => expect(debug).toHaveBeenCalled());
  });
});
