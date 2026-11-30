import { beforeEach, describe, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";

import {
  POWER_DEFAULT,
  loadPowerPrefs,
  savePowerPrefs,
  setActiveTurns,
} from "./power";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

beforeEach(() => {
  vi.mocked(invoke).mockReset().mockResolvedValue(undefined);
});

describe("power prefs", () => {
  it("loads and saves the declared shape", async () => {
    vi.mocked(invoke).mockResolvedValue({ preventSleepDuringTurns: true });

    await expect(loadPowerPrefs()).resolves.toEqual({
      preventSleepDuringTurns: true,
    });
    expect(invoke).toHaveBeenCalledWith("power_prefs");

    await savePowerPrefs(
      { preventSleepDuringTurns: false },
      { preventSleepDuringTurns: true },
    );
    expect(invoke).toHaveBeenCalledWith("set_power_prefs", {
      prefs: { preventSleepDuringTurns: false },
      expected: { preventSleepDuringTurns: true },
    });
  });

  it("defaults to leaving sleep alone", () => {
    expect(POWER_DEFAULT).toEqual({ preventSleepDuringTurns: false });
  });
});

describe("setActiveTurns", () => {
  it("normalizes and sorts the ids", async () => {
    await setActiveTurns(["b", "a", "b"]);

    expect(invoke).toHaveBeenCalledWith("set_active_turns", {
      sessionIds: ["a", "b"],
    });
  });

  it("serializes sends so an older set cannot land after a newer one", async () => {
    let releaseFirst: (() => void) | undefined;
    vi.mocked(invoke)
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            releaseFirst = resolve;
          }),
      )
      .mockResolvedValue(undefined);

    const first = setActiveTurns(["a"]);
    const second = setActiveTurns([]);
    await Promise.resolve();
    await Promise.resolve();

    expect(invoke).toHaveBeenCalledTimes(1);
    expect(invoke).toHaveBeenNthCalledWith(1, "set_active_turns", {
      sessionIds: ["a"],
    });

    if (!releaseFirst) throw new Error("the first send was not started");
    releaseFirst();
    await first;
    await second;

    expect(invoke).toHaveBeenCalledTimes(2);
    expect(invoke).toHaveBeenNthCalledWith(2, "set_active_turns", {
      sessionIds: [],
    });
  });

  it("keeps the queue moving after a failed call", async () => {
    vi.mocked(invoke)
      .mockRejectedValueOnce(new Error("host gone"))
      .mockResolvedValue(undefined);

    await expect(setActiveTurns(["a"])).rejects.toThrow("host gone");
    await expect(setActiveTurns([])).resolves.toBeUndefined();

    expect(invoke).toHaveBeenCalledTimes(2);
  });
});
