import { beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", () => ({ invoke }));

import { loadAutostart, saveAutostart } from "./autostart";

beforeEach(() => {
  invoke.mockReset();
});

describe("autostart", () => {
  it("reads the current state and start mode from the host", async () => {
    invoke.mockResolvedValue({ enabled: true, minimized: true });
    await expect(loadAutostart()).resolves.toEqual({
      enabled: true,
      minimized: true,
    });
    expect(invoke).toHaveBeenCalledWith("autostart_status");
  });

  it("asks the host to write or remove the entry", async () => {
    invoke.mockResolvedValue(undefined);
    await saveAutostart(false, false);
    expect(invoke).toHaveBeenCalledWith("autostart_set", {
      enabled: false,
      minimized: false,
    });
  });

  it("writes the minimized choice alongside the entry", async () => {
    invoke.mockResolvedValue(undefined);
    await saveAutostart(true, true);
    expect(invoke).toHaveBeenCalledWith("autostart_set", {
      enabled: true,
      minimized: true,
    });
  });
});
