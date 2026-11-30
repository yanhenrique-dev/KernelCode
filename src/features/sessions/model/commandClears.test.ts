import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadClearedCommands, saveClearedCommands } from "./commandClears";

const KEY = "kernelcode.commandsCleared.v1";

function mockLocalStorage() {
  const data = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
    removeItem: (key: string) => {
      data.delete(key);
    },
  });
  return data;
}

describe("cleared commands", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
    mockLocalStorage();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("round-trips the cleared keys per session", () => {
    saveClearedCommands("s1", new Set(["sh_1", "call_2"]));
    expect(loadClearedCommands("s1")).toEqual(new Set(["sh_1", "call_2"]));
    expect(loadClearedCommands("s2")).toEqual(new Set());
  });

  it("does not grow past the key limit", () => {
    const keys = new Set(Array.from({ length: 700 }, (_, index) => `k${index}`));
    saveClearedCommands("s1", keys);
    const stored = loadClearedCommands("s1");
    expect(stored.size).toBe(500);
    expect(stored.has("k699")).toBe(true);
    expect(stored.has("k0")).toBe(false);
  });

  it("keeps the newest sessions when the store is full", () => {
    for (let index = 0; index < 55; index += 1) {
      saveClearedCommands(`s${index}`, new Set([`k${index}`]));
    }
    const raw = localStorage.getItem(KEY)!;
    const store = JSON.parse(raw) as Record<string, string[]>;
    const sessions = Object.keys(store);
    expect(sessions.length).toBe(50);
    expect(sessions).toContain("s54");
    expect(sessions).not.toContain("s0");
  });

  it("ignores an empty session and malformed storage", () => {
    saveClearedCommands("", new Set(["x"]));
    expect(localStorage.getItem(KEY)).toBeNull();
    localStorage.setItem(KEY, "not json");
    expect(loadClearedCommands("s1")).toEqual(new Set());
  });
});
