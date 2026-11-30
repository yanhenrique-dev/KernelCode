import { describe, expect, it } from "vitest";
import { pruneByRevision } from "./effectShared";
import { ByteLruCache } from "./workerCache";

describe("ByteLruCache", () => {
  it("evicts the least recently used entry first", () => {
    const cache = new ByteLruCache<string>(10, (value) => value.length);
    cache.set("a", "aaaa");
    cache.set("b", "bbbb");
    cache.get("a");
    cache.set("c", "cccc");
    expect(cache.get("b")).toBeUndefined();
    expect(cache.get("a")).toBe("aaaa");
    expect(cache.get("c")).toBe("cccc");
  });

  it("refreshes the order on a hit", () => {
    const cache = new ByteLruCache<string>(8, (value) => value.length);
    cache.set("a", "aaaa");
    cache.set("b", "bbbb");
    cache.get("a");
    cache.set("c", "cc");
    expect(cache.get("a")).toBe("aaaa");
    expect(cache.get("b")).toBeUndefined();
    expect(cache.sizeBytes).toBe(6);
  });

  it("replaces a value without counting it twice", () => {
    const cache = new ByteLruCache<string>(10, (value) => value.length);
    cache.set("a", "aaaa");
    cache.set("a", "aa");
    expect(cache.sizeBytes).toBe(2);
  });

  it("evicts the new entry when it alone exceeds the budget", () => {
    const cache = new ByteLruCache<string>(2, (value) => value.length);
    cache.set("big", "aaaa");
    expect(cache.get("big")).toBeUndefined();
    expect(cache.sizeBytes).toBe(0);
  });

  it("ignores non-finite and negative sizes from the size function", () => {
    const notFinite = new ByteLruCache<string>(10, () => Number.NaN);
    notFinite.set("a", "aaaa");
    expect(notFinite.get("a")).toBe("aaaa");
    expect(notFinite.sizeBytes).toBe(0);

    const negative = new ByteLruCache<string>(10, () => -5);
    negative.set("a", "aaaa");
    expect(negative.get("a")).toBe("aaaa");
    expect(negative.sizeBytes).toBe(0);
  });

  it("drops entries that fail the revision check", () => {
    const cache = new ByteLruCache<string>(100, (value) => value.length);
    cache.set("/bg.png?v=1", "a");
    cache.set("/bg.png?v=2", "bb");
    pruneByRevision(cache, 1);
    expect(cache.get("/bg.png?v=1")).toBeUndefined();
    expect(cache.sizeBytes).toBe(2);
  });
});
