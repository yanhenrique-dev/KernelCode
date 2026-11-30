// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { newPerfLines } from "./perfLog";

const measure = (
  name: string,
  startTime: number,
  duration: number,
  detail?: unknown,
): PerformanceMeasure =>
  ({ name, startTime, duration, detail }) as PerformanceMeasure;

describe("newPerfLines", () => {
  it("keeps only kernelcode measures", () => {
    const lines = newPerfLines(
      [measure("kernelcode:tab-switch", 10, 42), measure("other", 1, 1)],
      new Set(),
    );
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0])).toMatchObject({
      name: "kernelcode:tab-switch",
      startTime: 10,
      durationMs: 42,
    });
  });

  it("does not send the same measure twice", () => {
    const sent = new Set<string>();
    const entry = measure("kernelcode:tab-switch", 10, 42);
    expect(newPerfLines([entry], sent)).toHaveLength(1);
    expect(newPerfLines([entry], sent)).toHaveLength(0);
  });

  it("keeps measure detail", () => {
    const lines = newPerfLines(
      [measure("kernelcode:stream-visible", 5, 30, { commitMs: 12 })],
      new Set(),
    );
    expect(JSON.parse(lines[0]).detail).toEqual({ commitMs: 12 });
  });
});
