import { describe, expect, it } from "vitest";

import { sameSettings } from "./settings";

describe("sameSettings", () => {
  it("accepts the same map, including two empty/undefined maps", () => {
    expect(sameSettings({ model: "a" }, { model: "a" })).toBe(true);
    expect(sameSettings(undefined, {})).toBe(true);
    expect(sameSettings({}, undefined)).toBe(true);
  });

  it("rejects a changed value or a different key set", () => {
    expect(sameSettings({ model: "a" }, { model: "b" })).toBe(false);
    expect(sameSettings({ model: "a" }, { model: "a", temp: "1" })).toBe(false);
  });
});
