import { describe, expect, it } from "vitest";

import type { Tab } from "../../features/workspace/model/titleTab";
import { titleTabsEqual } from "./titleTabs";

function tab(overrides: Partial<Tab> = {}): Tab {
  return {
    id: "tab-1",
    project: "kernelcode",
    title: "Session",
    more: [],
    sessionCount: 1,
    harnesses: ["opencode"],
    busyHarnesses: [],
    files: [],
    ...overrides,
  };
}

describe("titleTabsEqual", () => {
  it("accepts empty and identical lists", () => {
    expect(titleTabsEqual([], [])).toBe(true);
    expect(titleTabsEqual([tab()], [tab()])).toBe(true);
  });

  it("rejects different lengths and ids", () => {
    expect(titleTabsEqual([tab()], [])).toBe(false);
    expect(titleTabsEqual([tab()], [tab({ id: "tab-2" })])).toBe(false);
  });

  it("compares nested mono, list and flag state", () => {
    const mono: NonNullable<Tab["mono"]> = {
      mascot: "fox",
      color: "blue",
      status: "idle",
    };
    const base = tab({
      mono,
      doneHarnesses: ["opencode"],
      files: ["a.ts"],
      multiPane: true,
      blank: false,
    });
    expect(titleTabsEqual([base], [{ ...base }])).toBe(true);
    expect(
      titleTabsEqual([base], [
        { ...base, mono: { ...mono, status: "working" } },
      ]),
    ).toBe(false);
    expect(titleTabsEqual([base], [{ ...base, files: ["b.ts"] }])).toBe(false);
    expect(titleTabsEqual([base], [{ ...base, multiPane: false }])).toBe(false);
    expect(titleTabsEqual([base], [{ ...base, blank: true }])).toBe(false);
  });

  it("treats an absent done list as empty", () => {
    expect(
      titleTabsEqual(
        [tab({ doneHarnesses: undefined })],
        [tab({ doneHarnesses: [] })],
      ),
    ).toBe(true);
  });
});
