import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_SESSION_SIDEBAR_FILTERS,
  loadSessionSidebarFilters,
  saveSessionSidebarFilters,
} from "./sessionFilters";

describe("session sidebar filters", () => {
  let storage: Map<string, string>;

  beforeEach(() => {
    storage = new Map();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => {
        storage.set(key, value);
      },
      removeItem: (key: string) => {
        storage.delete(key);
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("round-trips showUnavailable across a reload", () => {
    saveSessionSidebarFilters({
      ...DEFAULT_SESSION_SIDEBAR_FILTERS,
      showUnavailable: true,
    });

    expect(loadSessionSidebarFilters().showUnavailable).toBe(true);
  });
});
