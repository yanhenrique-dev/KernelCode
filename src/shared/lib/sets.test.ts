import { describe, expect, it } from "vitest";

import { setsEqual } from "./sets";

describe("setsEqual", () => {
  it("accepts equal sets regardless of insertion order", () => {
    expect(setsEqual(new Set(["a", "b"]), new Set(["b", "a"]))).toBe(true);
    expect(setsEqual(new Set<string>(), new Set<string>())).toBe(true);
  });

  it("rejects different sizes and different members", () => {
    expect(setsEqual(new Set(["a"]), new Set(["a", "b"]))).toBe(false);
    expect(setsEqual(new Set(["a"]), new Set(["b"]))).toBe(false);
  });
});
