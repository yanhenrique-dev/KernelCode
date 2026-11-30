// @vitest-environment happy-dom
import { beforeEach, expect, it, vi } from "vitest";

beforeEach(() => {
  vi.resetModules();
  vi.unstubAllGlobals();
});

it("a blocked storage cannot turn the measurement flag into a boot failure", async () => {
  vi.stubGlobal("localStorage", {
    getItem: () => {
      throw new Error("SecurityError");
    },
  });

  const measurement = await import("./navigationPerformance");

  expect(() => measurement.beginTabSwitch("tab-1")).not.toThrow();
  expect(() => measurement.commitTabSwitch("tab-1")).not.toThrow();
});
