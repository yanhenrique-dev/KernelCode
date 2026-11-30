import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { getVersion, getBundleType, check, relaunch } = vi.hoisted(() => ({
  getVersion: vi.fn(),
  getBundleType: vi.fn(),
  check: vi.fn(),
  relaunch: vi.fn(),
}));

vi.mock("@tauri-apps/api/app", () => ({
  getVersion,
  getBundleType,
  BundleType: { Nsis: "nsis", Msi: "msi", Deb: "deb", Rpm: "rpm", AppImage: "appimage", App: "app" },
}));
vi.mock("@tauri-apps/plugin-updater", () => ({ check }));
vi.mock("@tauri-apps/plugin-process", () => ({ relaunch }));
vi.mock("../model/sounds", () => ({ announceUpdateAvailable: vi.fn() }));

import { packageManagerHint, probeForUpdate, runUpdateFlow } from "./updater";

describe("updater", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", { getItem: () => "en", setItem: vi.fn() });
    getBundleType.mockResolvedValue("appimage");
  });

  afterEach(() => {
    vi.resetAllMocks();
    vi.unstubAllGlobals();
  });

  it("keeps automatic checks quiet when updater endpoints are missing", async () => {
    getVersion.mockResolvedValue("0.1.23");
    check.mockRejectedValue(new Error("Updater does not have any endpoints set"));

    await expect(runUpdateFlow(false)).resolves.toEqual({
      phase: "idle",
      currentVersion: "0.1.23",
      reason: "not_configured",
    });
  });

  it("reports an unconfigured build without a native dialog", async () => {
    getVersion.mockResolvedValue("0.1.23");
    check.mockRejectedValue(new Error("Updater does not have any endpoints set"));

    await expect(runUpdateFlow(true)).resolves.toEqual({
      phase: "idle",
      currentVersion: "0.1.23",
      reason: "not_configured",
    });
  });

  it("still reports real updater failures", async () => {
    getVersion.mockResolvedValue("0.1.23");
    check.mockRejectedValue(new Error("network failed"));

    await expect(runUpdateFlow(true)).resolves.toMatchObject({
      phase: "error",
      error: "network failed",
    });
  });

  it.each(["deb", "rpm"] as const)("names one %s installer without external links", (kind) => {
    const hint = packageManagerHint(kind);
    expect(hint).not.toMatch(/https?:\/\//);
    expect(hint).not.toMatch(/[*<>]/);
    expect(hint).toContain("Replace the file name");
    expect(hint).toContain(kind === "deb" ? "sudo apt install ./KernelCode_X.Y.Z_amd64.deb" : "sudo dnf install ./KernelCode-X.Y.Z-1.x86_64.rpm");
  });

  it.each(["deb", "rpm"] as const)(
    "sends %s installs to their package manager without checking the feed",
    async (kind) => {
    getVersion.mockResolvedValue("0.9.0");
    getBundleType.mockResolvedValue(kind);

    await expect(runUpdateFlow(true)).resolves.toEqual({
      phase: "idle",
      currentVersion: "0.9.0",
      packageManaged: kind,
    });
    expect(check).not.toHaveBeenCalled();
  });

  it("keeps the automatic probe silent on package-managed installs", async () => {
    getBundleType.mockResolvedValue("deb");

    await expect(probeForUpdate()).resolves.toBeNull();
    expect(check).not.toHaveBeenCalled();
  });

  it("still checks the feed for AppImage installs", async () => {
    getVersion.mockResolvedValue("0.9.0");
    check.mockResolvedValue(null);

    await expect(runUpdateFlow(false)).resolves.toEqual({
      phase: "current",
      currentVersion: "0.9.0",
    });
    expect(check).toHaveBeenCalledOnce();
  });

  it("treats a feed without this platform as unavailable, not as a failure", async () => {
    getVersion.mockResolvedValue("0.9.0");
    check.mockRejectedValue(
      new Error(
        'None of the fallback platforms `["linux-x86_64-deb", "linux-x86_64"]` were found in the response `platforms` object',
      ),
    );

    await expect(runUpdateFlow(true)).resolves.toEqual({
      phase: "idle",
      currentVersion: "0.9.0",
      reason: "not_available",
    });
  });

  it("returns an available update for the UI to confirm and install", async () => {
    getVersion.mockResolvedValue("0.9.0");
    check.mockResolvedValue({
      version: "0.9.1",
      downloadAndInstall: vi.fn(),
    });

    await expect(runUpdateFlow(true)).resolves.toEqual({
      phase: "available",
      currentVersion: "0.9.0",
      availableVersion: "0.9.1",
    });
  });
});
