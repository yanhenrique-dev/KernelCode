// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  applyCatalogCache,
  beginCatalogLoad,
  catalogDefaultId,
  catalogEntry,
  catalogFailureLabel,
  catalogModels,
  catalogStatus,
  clearCatalogCache,
  failCatalog,
  getCatalogVersion,
  isCatalogStale,
  rememberCatalog,
  resetCatalog,
  setCatalog,
  subscribeCatalog,
} from "./catalog";
import type { AgentModel } from "./modelTypes";
import { defaultModelId } from "./models";

beforeEach(() => {
  clearCatalogCache();
  resetCatalog();
});

afterEach(() => {
  clearCatalogCache();
  resetCatalog();
});

const mock = (id: string, name: string): AgentModel => ({
  id,
  harness: "opencode",
  name,
  nativeId: id.split(":")[1] ?? id,
});

describe("catalog store", () => {
  it("restores a saved catalog as cache, not live", () => {
    rememberCatalog("opencode", [mock("opencode:p/a", "Model A")]);
    expect(applyCatalogCache()).toBe(1);

    expect(catalogModels("opencode")?.[0]?.name).toBe("Model A");
    expect(catalogEntry("opencode").source).toBe("cache");
    expect(catalogStatus("opencode").state).toBe("idle");
  });

  it("keeps the cached default when the live probe fails", () => {
    rememberCatalog(
      "opencode",
      [mock("opencode:p/a", "Model A"), mock("opencode:p/b", "Model B")],
      "opencode:p/b",
    );
    expect(applyCatalogCache()).toBe(1);

    failCatalog("opencode", "probe-failed");

    expect(catalogDefaultId("opencode")).toBe("opencode:p/b");
    expect(defaultModelId("opencode")).toBe("opencode:p/b");
  });

  it("expires entries past the six-hour window", () => {
    rememberCatalog("opencode", [mock("opencode:p/a", "Model A")]);
    const eightHours = 8 * 60 * 60 * 1000;
    expect(applyCatalogCache(Date.now() + eightHours)).toBe(0);
    expect(catalogModels("opencode")).toBeNull();
  });

  it("applies entries inside the window", () => {
    rememberCatalog("opencode", [mock("opencode:p/a", "Model A")]);
    const oneHour = 60 * 60 * 1000;
    expect(applyCatalogCache(Date.now() + oneHour)).toBe(1);
  });

  it("ignores an empty catalog instead of caching it", () => {
    rememberCatalog("opencode", []);
    expect(applyCatalogCache()).toBe(0);
  });

  it("tolerates corrupt cache payloads", () => {
    rememberCatalog("opencode", [mock("opencode:p/a", "Model A")]);
    localStorage.setItem(
      "kernelcode.harnessCatalogCache",
      "nope{ this is not json",
    );
    expect(applyCatalogCache()).toBe(0);
    localStorage.setItem(
      "kernelcode.harnessCatalogCache",
      JSON.stringify({ opencode: { savedAt: Date.now(), models: {} } }),
    );
    expect(applyCatalogCache()).toBe(0);
  });

  it("is idempotent and never overrides a live catalog", () => {
    rememberCatalog("opencode", [mock("opencode:p/a", "Model A")]);
    expect(applyCatalogCache()).toBe(1);
    expect(applyCatalogCache()).toBe(0);

    setCatalog("opencode", [mock("opencode:p/b", "Model B")], undefined, "live");
    expect(applyCatalogCache()).toBe(0);
    expect(catalogModels("opencode")?.[0]?.name).toBe("Model B");
  });

  it("rejects malformed cache metadata", () => {
    localStorage.setItem(
      "kernelcode.harnessCatalogCache",
      JSON.stringify({
        opencode: {
          schema: 2,
          savedAt: "yesterday",
          models: [mock("opencode:p/a", "Model A")],
        },
      }),
    );
    expect(applyCatalogCache()).toBe(0);

    localStorage.setItem(
      "kernelcode.harnessCatalogCache",
      JSON.stringify({
        opencode: {
          schema: 2,
          savedAt: Date.now(),
          models: [],
        },
      }),
    );
    expect(applyCatalogCache()).toBe(0);

    localStorage.setItem(
      "kernelcode.harnessCatalogCache",
      JSON.stringify({
        opencode: {
          schema: 2,
          savedAt: Date.now(),
          models: { id: "opencode:p/a" },
        },
      }),
    );
    expect(applyCatalogCache()).toBe(0);
  });

  it("ignores a non-object cache payload", () => {
    localStorage.setItem("kernelcode.harnessCatalogCache", "null");
    expect(applyCatalogCache()).toBe(0);
  });

  it("rejects malformed model entries in a cached catalog", () => {
    localStorage.setItem(
      "kernelcode.harnessCatalogCache",
      JSON.stringify({
        opencode: {
          schema: 2,
          savedAt: Date.now(),
          models: [null, "not-a-model", { id: 1 }, { id: "ok", harness: 1 }],
        },
      }),
    );
    expect(applyCatalogCache()).toBe(0);
    expect(catalogDefaultId("opencode")).toBeUndefined();
  });

  it("does not cache an empty catalog and tolerates blocked storage", () => {
    setCatalog("opencode", [], undefined, "live");
    expect(catalogModels("opencode")).toBeNull();

    const remove = vi
      .spyOn(Storage.prototype, "removeItem")
      .mockImplementation(() => {
        throw new Error("storage blocked");
      });
    expect(() => clearCatalogCache()).not.toThrow();
    remove.mockRestore();
  });

  it("marks a stored catalog stale only after the six-hour window", () => {
    expect(isCatalogStale("opencode")).toBe(false);
    rememberCatalog("opencode", [mock("opencode:p/a", "Model A")]);
    expect(isCatalogStale("opencode")).toBe(false);
    const sevenHours = 7 * 60 * 60 * 1000;
    expect(isCatalogStale("opencode", Date.now() + sevenHours)).toBe(true);
  });

  it("treats an entry written with an older schema as stale", () => {
    localStorage.setItem(
      "kernelcode.harnessCatalogCache",
      JSON.stringify({
        opencode: {
          schema: 1,
          savedAt: Date.now(),
          models: [mock("opencode:p/a", "Model A")],
        },
      }),
    );
    expect(isCatalogStale("opencode")).toBe(true);
    expect(applyCatalogCache()).toBe(0);
  });

  it("publishes a cached catalog without persisting it", () => {
    setCatalog("opencode", [mock("opencode:p/a", "Model A")], "opencode:p/a", "cache");

    expect(catalogEntry("opencode").source).toBe("cache");
    expect(catalogStatus("opencode").state).toBe("idle");
    expect(localStorage.getItem("kernelcode.harnessCatalogCache")).toBeNull();
  });

  it("ignores a null cache entry", () => {
    localStorage.setItem(
      "kernelcode.harnessCatalogCache",
      JSON.stringify({ opencode: null }),
    );
    expect(applyCatalogCache()).toBe(0);
  });

  it("does not throw when a cache write is blocked", () => {
    const set = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(() => {
        throw new Error("storage blocked");
      });
    expect(() =>
      rememberCatalog("opencode", [mock("opencode:p/a", "Model A")]),
    ).not.toThrow();
    set.mockRestore();
  });

  it("keeps the previous models while loading and after a failure", () => {
    setCatalog("opencode", [mock("opencode:p/a", "Model A")], undefined, "live");
    beginCatalogLoad("opencode");
    expect(catalogStatus("opencode").state).toBe("loading");
    expect(catalogModels("opencode")).toHaveLength(1);

    failCatalog("opencode", "probe-failed");
    expect(catalogStatus("opencode").state).toBe("failed");
    expect(catalogStatus("opencode").reason).toBe("probe-failed");
    expect(catalogModels("opencode")).toHaveLength(1);
    expect(catalogFailureLabel("probe-failed")).toBe(
      "OpenCode could not be reached",
    );
  });

  it("bumps the version and notifies subscribers", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeCatalog(listener);
    const before = getCatalogVersion();
    beginCatalogLoad("opencode");
    expect(getCatalogVersion()).not.toBe(before);
    expect(listener).toHaveBeenCalled();
    unsubscribe();
  });
});
