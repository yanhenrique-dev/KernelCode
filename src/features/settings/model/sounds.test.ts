import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const play = vi.fn();
const set = vi.fn();
const unlock = vi.fn(async (..._args: unknown[]) => true);
const tauri = vi.hoisted(() => ({
  invoke: vi.fn(() => Promise.resolve()),
}));
const windowState = vi.hoisted(() => ({ label: "main" as string }));

vi.mock("@tauri-apps/api/core", () => tauri);
vi.mock("../../../platform/tauri/window", () => ({
  getCurrentWindow: () => ({ label: windowState.label }),
}));
vi.mock("@foleyjs/core", () => ({
  play: (...args: unknown[]) => play(...args),
  set: (...args: unknown[]) => set(...args),
  unlock: (...args: unknown[]) => unlock(...args),
}));

import {
  announceUpdateAvailable,
  loadSoundsEnabled,
  loadSoundsVolume,
  playCue,
  resetSoundCues,
  saveSoundsEnabled,
  saveSoundsVolume,
  SOUNDS_DEFAULT,
  SOUNDS_VOLUME,
  SOUNDS_VOLUME_DEFAULT,
} from "./sounds";
import { updateNotificationPreferences } from "../../notifications/model/notificationPreferences";
import { saveNotificationsEnabled } from "../../notifications/data/notifications";

const KEY = "kernelcode.sounds";

function mockLocalStorage() {
  const data = new Map<string, string>();
  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
    removeItem: (key: string) => {
      data.delete(key);
    },
    clear: () => {
      data.clear();
    },
    key: (index: number) => [...data.keys()][index] ?? null,
    get length() {
      return data.size;
    },
  };
  Object.defineProperty(globalThis, "localStorage", {
    value: storage,
    configurable: true,
  });
}

describe("sounds", () => {
  beforeEach(() => {
    mockLocalStorage();
    play.mockClear();
    set.mockClear();
    unlock.mockClear();
    tauri.invoke.mockClear();
    windowState.label = "main";
    delete (globalThis as { isTauri?: boolean }).isTauri;
    saveNotificationsEnabled(true);
    resetSoundCues();
  });

  afterEach(() => {
    localStorage.removeItem(KEY);
    resetSoundCues();
  });

  it("defaults to on", () => {
    expect(SOUNDS_DEFAULT).toBe(true);
    expect(loadSoundsEnabled()).toBe(true);
  });

  it("defaults volume to 50 percent", () => {
    expect(SOUNDS_VOLUME_DEFAULT).toBe(50);
    expect(loadSoundsVolume()).toBe(50);
  });

  it("persists the volume preference", () => {
    saveSoundsVolume(80);
    expect(localStorage.getItem("kernelcode.soundsVolume")).toBe("80");
    expect(loadSoundsVolume()).toBe(80);
    saveSoundsVolume(120);
    expect(loadSoundsVolume()).toBe(100);
    saveSoundsVolume(-5);
    expect(loadSoundsVolume()).toBe(0);
  });

  it("falls back to the default volume for a non-finite value", () => {
    saveSoundsVolume(80);
    saveSoundsVolume(Number.NaN);

    expect(loadSoundsVolume()).toBe(SOUNDS_VOLUME_DEFAULT);
    expect(localStorage.getItem("kernelcode.soundsVolume")).toBe(
      String(SOUNDS_VOLUME_DEFAULT),
    );
  });

  it("ignores an unknown cue instead of throwing", () => {
    expect(playCue("not-a-cue" as "switch")).toBe(false);
    expect(play).not.toHaveBeenCalled();
  });

  it("applies the volume to the native cue path", () => {
    vi.stubGlobal("isTauri", true);
    try {
      saveSoundsVolume(40);
      playCue("turnFinished", { projectId: "work", category: "agentFinished" });
      expect(tauri.invoke).toHaveBeenCalledWith("play_cue", {
        cue: "turnFinished",
        volume: 0.9 * 0.4,
      });
      expect(play).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("applies the volume to Foley", () => {
    saveSoundsVolume(30);
    resetSoundCues();
    playCue("turnFinished", { projectId: "work", category: "agentFinished" });
    expect(set).toHaveBeenLastCalledWith({ muted: false, volume: 0.3 });
  });

  it("silences every cue at zero volume without turning sounds off", () => {
    saveSoundsVolume(0);
    expect(loadSoundsEnabled()).toBe(true);
    playCue("turnFinished", { projectId: "work", category: "agentFinished" });
    expect(tauri.invoke).not.toHaveBeenCalled();
    expect(play).not.toHaveBeenCalled();
  });

  it("keeps interface cues independent of the notifications switch", () => {
    vi.useFakeTimers();
    vi.setSystemTime(10_000);
    try {
      saveNotificationsEnabled(false);
      play.mockClear();
      playCue("switch");
      vi.advanceTimersByTime(200);
      playCue("copy");
      expect(play.mock.calls).toEqual([
        ["switch", { volume: 0.9 }],
        ["tap", { volume: 0.7 }],
      ]);
      playCue("turnFinished", { projectId: "work", category: "agentFinished" });
      expect(play).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("silences notification cues when notifications are off", () => {
    saveNotificationsEnabled(false);
    play.mockClear();
    playCue("turnFinished", { projectId: "work", category: "agentFinished" });
    playCue("inputRequested", { projectId: "work", category: "agentInput" });
    playCue("updateAvailable");
    expect(play).not.toHaveBeenCalled();
  });

  it("plays a notification cue in preview mode with notifications off", () => {
    saveNotificationsEnabled(false);
    play.mockClear();
    playCue("turnFinished", { preview: true });
    expect(play).toHaveBeenCalledWith("success", { volume: 0.9 });
  });

  it("uses the native path for a preview with notifications off", () => {
    vi.stubGlobal("isTauri", true);
    try {
      saveNotificationsEnabled(false);
      tauri.invoke.mockClear();
      playCue(
        "turnFinished",
        { projectId: "work", category: "agentFinished" },
        { preview: true },
      );
      expect(tauri.invoke).toHaveBeenCalledWith("play_cue", {
        cue: "turnFinished",
        volume: 0.9 * SOUNDS_VOLUME,
      });
      expect(play).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("keeps preview silent when sounds are off or volume is zero", () => {
    saveSoundsEnabled(false);
    play.mockClear();
    expect(playCue("turnFinished", { preview: true })).toBe(false);
    expect(play).not.toHaveBeenCalled();

    saveSoundsEnabled(true);
    saveSoundsVolume(0);
    play.mockClear();
    expect(playCue("turnFinished", { preview: true })).toBe(true);
    expect(play).not.toHaveBeenCalled();
  });

  it("persists an off switch", () => {
    saveSoundsEnabled(false);
    expect(localStorage.getItem(KEY)).toBe("0");
    expect(loadSoundsEnabled()).toBe(false);
    expect(set).toHaveBeenLastCalledWith({
      muted: true,
      volume: SOUNDS_VOLUME,
    });
    saveSoundsEnabled(true);
    expect(loadSoundsEnabled()).toBe(true);
    expect(set).toHaveBeenLastCalledWith({
      muted: false,
      volume: SOUNDS_VOLUME,
    });
    expect(unlock).toHaveBeenCalled();
  });

  it("reuses the legacy volume key as a 0–100 preference", () => {
    localStorage.setItem("kernelcode.soundsVolume", "80");
    resetSoundCues();
    playCue("turnFinished", { projectId: "work", category: "agentFinished" });
    expect(set).toHaveBeenLastCalledWith({
      muted: false,
      volume: 0.8,
    });
    expect(tauri.invoke).not.toHaveBeenCalled();
    expect(play).toHaveBeenCalledWith("success", { volume: 0.9 });
  });

  it("plays the mapped cue when enabled", () => {
    // Each call lands after the stacking window, like a user hearing one cue
    // at a time; the anti-stack test below covers the overlapped case.
    resetSoundCues();
    playCue("turnFinished", { projectId: "work", category: "agentFinished" });
    expect(set).toHaveBeenCalledWith({
      muted: false,
      volume: SOUNDS_VOLUME,
    });
    expect(play).toHaveBeenCalledWith("success", { volume: 0.9 });
    resetSoundCues();
    playCue("inboxUnseen", { projectId: "work", category: "issues" });
    expect(play).toHaveBeenCalledWith("chime", { volume: 0.8 });
    resetSoundCues();
    playCue("linkedActivity", { projectId: "work", category: "pullRequests" });
    expect(play).toHaveBeenCalledWith("bubble", { volume: 0.8 });
    resetSoundCues();
    playCue("updateAvailable");
    expect(play).toHaveBeenCalledWith("chime", { volume: 0.65 });
    resetSoundCues();
    playCue("switch");
    expect(play).toHaveBeenCalledWith("switch", { volume: 0.9 });
    resetSoundCues();
    playCue("copy");
    expect(play).toHaveBeenCalledWith("tap", { volume: 0.7 });
  });

  it("softens a cue that lands inside the stacking window", () => {
    vi.useFakeTimers();
    vi.setSystemTime(10_000);
    try {
      playCue("turnFinished", { projectId: "work", category: "agentFinished" });
      expect(play).toHaveBeenLastCalledWith("success", { volume: 0.9 });
      vi.advanceTimersByTime(20);
      playCue("turnFinished", { projectId: "work", category: "agentFinished" });
      expect(play).toHaveBeenLastCalledWith("success", { volume: 0.45 });
      vi.advanceTimersByTime(200);
      playCue("turnFinished", { projectId: "work", category: "agentFinished" });
      expect(play).toHaveBeenLastCalledWith("success", { volume: 0.9 });
    } finally {
      vi.useRealTimers();
    }
  });

  describe("cue bursts", () => {
    const finished = (projectId: string, occurredAt: number) => ({
      projectId,
      category: "agentFinished" as const,
      occurredAt,
    });
    const input = (projectId: string, occurredAt: number) => ({
      projectId,
      category: "agentInput" as const,
      occurredAt,
    });

    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(10_000);
    });

    afterEach(() => vi.useRealTimers());

    it("plays one cue for three finishes inside the window", () => {
      playCue("turnFinished", finished("a", 10_000));
      vi.advanceTimersByTime(100);
      playCue("turnFinished", finished("b", 10_100));
      vi.advanceTimersByTime(100);
      playCue("turnFinished", finished("c", 10_200));
      expect(play).toHaveBeenCalledTimes(1);
      expect(play).toHaveBeenCalledWith("success", { volume: 0.9 });
    });

    it("plays one cue for three approvals inside the window", () => {
      playCue("inputRequested", input("a", 10_000));
      vi.advanceTimersByTime(100);
      playCue("inputRequested", input("b", 10_100));
      vi.advanceTimersByTime(100);
      playCue("inputRequested", input("c", 10_200));
      expect(play).toHaveBeenCalledTimes(1);
      expect(play).toHaveBeenCalledWith("ping", { volume: 0.75 });
    });

    it("does not suppress different cue families", () => {
      playCue("turnFinished", finished("a", 10_000));
      vi.advanceTimersByTime(100);
      playCue("inputRequested", input("b", 10_100));
      expect(play.mock.calls).toEqual([
        ["success", { volume: 0.9 }],
        ["ping", { volume: 0.75 }],
      ]);
    });

    it("plays again after the window expires", () => {
      playCue("turnFinished", finished("a", 10_000));
      vi.advanceTimersByTime(1_000);
      playCue("turnFinished", finished("b", 11_000));
      expect(play).toHaveBeenCalledTimes(2);
    });
  });

  it("is silent when muted", () => {
    saveSoundsEnabled(false);
    play.mockClear();
    playCue("turnFinished", { projectId: "work", category: "agentFinished" });
    expect(play).not.toHaveBeenCalled();
  });

  it("suppresses project cues without silencing allowed projects or app-wide cues", () => {
    updateNotificationPreferences(["private"], { mutedUntil: null });
    playCue("turnFinished", {
      projectId: "private",
      category: "agentFinished",
    });
    expect(play).not.toHaveBeenCalled();
    playCue("inboxUnseen", { projectId: "work", category: "pullRequests" });
    resetSoundCues();
    playCue("updateAvailable");
    expect(play.mock.calls).toEqual([
      ["chime", { volume: 0.8 }],
      ["chime", { volume: 0.65 }],
    ]);
  });

  it("does not catch up on project activity from before global sounds were re-enabled", () => {
    vi.useFakeTimers();
    vi.setSystemTime(1000);
    try {
      saveSoundsEnabled(false);
      vi.setSystemTime(2000);
      saveSoundsEnabled(true);
      playCue("inboxUnseen", {
        projectId: "work",
        category: "issues",
        occurredAt: 1500,
      });
      expect(play).not.toHaveBeenCalled();
      playCue("inboxUnseen", {
        projectId: "work",
        category: "issues",
        occurredAt: 2050,
      });
      expect(play).toHaveBeenCalledExactlyOnceWith("chime", {
        volume: 0.8,
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("uses the Rust host backend inside the desktop app", () => {
    vi.stubGlobal("isTauri", true);
    try {
      playCue("turnFinished", { projectId: "work", category: "agentFinished" });
      expect(tauri.invoke).toHaveBeenCalledWith("play_cue", {
        cue: "turnFinished",
        volume: 0.9 * SOUNDS_VOLUME,
      });
      expect(play).not.toHaveBeenCalled();
      expect(unlock).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("dings once per update version", () => {
    announceUpdateAvailable("0.2.0");
    expect(play).toHaveBeenCalledTimes(1);
    expect(play).toHaveBeenCalledWith("chime", { volume: 0.65 });
    announceUpdateAvailable("0.2.0");
    expect(play).toHaveBeenCalledTimes(1);
    announceUpdateAvailable("0.2.1");
    expect(play).toHaveBeenCalledTimes(2);
  });
  it("does not double-chime notification cues in a secondary window", () => {
    windowState.label = "secondary";
    playCue("turnFinished", { projectId: "work", category: "agentFinished" });
    playCue("inputRequested", { projectId: "work", category: "agentInput" });
    expect(play).not.toHaveBeenCalled();
    expect(tauri.invoke).not.toHaveBeenCalled();

    playCue("switch");
    expect(play).toHaveBeenCalledWith("switch", { volume: 0.9 });
  });

  it("keeps a muted switch in memory when localStorage is blocked", () => {
    const storage = localStorage as Storage & {
      setItem: (key: string, value: string) => void;
    };
    const original = storage.setItem;
    storage.setItem = () => {
      throw new Error("quota exceeded");
    };
    try {
      saveSoundsEnabled(false);
      expect(loadSoundsEnabled()).toBe(false);
    } finally {
      storage.setItem = original;
      // Clear the in-memory fallback once storage works again.
      saveSoundsEnabled(true);
    }
  });

});
