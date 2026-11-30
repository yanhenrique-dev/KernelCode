import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(),
}));

vi.mock("@tauri-apps/api/core", () => ({ invoke: mocks.invoke }));

import {
  loadProviderBinaryPath,
  saveProviderBinaryPath,
} from "./providerBinaryPaths";

beforeEach(() => {
  mocks.invoke.mockReset();
  vi.stubGlobal("localStorage", {
    getItem: vi.fn(() => null),
    setItem: vi.fn(),
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("provider binary paths", () => {
  it("repairs malformed storage when saving a path", () => {
    let stored = "not json";
    vi.mocked(localStorage.getItem).mockImplementation(() => stored);
    vi.mocked(localStorage.setItem).mockImplementation((_key, value) => {
      stored = value;
    });
    expect(saveProviderBinaryPath("opencode", "/opt/opencode")).toBe(true);
    expect(loadProviderBinaryPath("opencode")).toBe("/opt/opencode");
  });

  it("filters non-string paths before runtime initialization", async () => {
    const stored = JSON.stringify({ opencode: null, other: "/opt/opencode" });
    vi.mocked(localStorage.getItem).mockImplementation(() => stored);
    mocks.invoke.mockResolvedValue({ opencode: "/opt/opencode" });

    vi.resetModules();
    const providerPaths = await import("./providerBinaryPaths");
    await providerPaths.initializeProviderBinaryPaths();

    // Null values are dropped before they reach the host.
    expect(mocks.invoke).toHaveBeenCalledWith("harness_runtime_binary_paths", {
      paths: { other: "/opt/opencode" },
    });
    expect(providerPaths.runtimeProviderBinaryPath("opencode")).toBe(
      "/opt/opencode",
    );
  });

  it("keeps the active path unchanged across windows until restart", async () => {
    let stored = JSON.stringify({ opencode: "/opt/opencode/old" });
    vi.mocked(localStorage.getItem).mockImplementation(() => stored);
    vi.mocked(localStorage.setItem).mockImplementation((_key, value) => {
      stored = value;
    });
    mocks.invoke.mockResolvedValue({ opencode: "/opt/opencode/old" });

    vi.resetModules();
    const firstWindow = await import("./providerBinaryPaths");
    await firstWindow.initializeProviderBinaryPaths();
    expect(firstWindow.runtimeProviderBinaryPath("opencode")).toBe("/opt/opencode/old");

    firstWindow.saveProviderBinaryPath("opencode", "/opt/opencode/new");
    expect(firstWindow.runtimeProviderBinaryPath("opencode")).toBe("/opt/opencode/old");
    expect(firstWindow.providerBinaryPathChangePending("opencode")).toBe(true);

    vi.resetModules();
    const secondWindow = await import("./providerBinaryPaths");
    await secondWindow.initializeProviderBinaryPaths();
    expect(secondWindow.runtimeProviderBinaryPath("opencode")).toBe("/opt/opencode/old");
    expect(secondWindow.providerBinaryPathChangePending("opencode")).toBe(true);

    mocks.invoke.mockResolvedValue({ opencode: "/opt/opencode/new" });
    vi.resetModules();
    const restartedWindow = await import("./providerBinaryPaths");
    await restartedWindow.initializeProviderBinaryPaths();
    expect(restartedWindow.runtimeProviderBinaryPath("opencode")).toBe("/opt/opencode/new");
    expect(restartedWindow.providerBinaryPathChangePending("opencode")).toBe(false);
  });

  it("reports storage failures without claiming the path was saved", () => {
    vi.mocked(localStorage.setItem).mockImplementation(() => {
      throw new Error("storage full");
    });
    expect(saveProviderBinaryPath("opencode", "/opt/opencode")).toBe(false);
  });
});
