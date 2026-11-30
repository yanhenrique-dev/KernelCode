// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { startMotionMeasure } from "./motionMeasure";

let queue: FrameRequestCallback[];
let nextId: number;

beforeEach(() => {
  localStorage.setItem("kernelcode.measureMotion", "1");
  window.__kernelcodeMotion = [];
  queue = [];
  nextId = 0;
  vi.stubGlobal("requestAnimationFrame", (frame: FrameRequestCallback) => {
    queue.push(frame);
    return (nextId += 1);
  });
  vi.stubGlobal("cancelAnimationFrame", () => {});
});

afterEach(() => {
  window.__kernelcodeMotion = undefined;
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function pump(times: number): void {
  for (let index = 0; index < times; index += 1) {
    const frame = queue.shift();
    if (!frame) break;
    frame(index * 16);
  }
}

it("finishes the sample when settleFrames is not a finite number", () => {
  const stop = startMotionMeasure({
    kind: "audit",
    plannedDuration: 100,
    settleFrames: Number.NaN,
  });
  pump(1);
  stop();
  pump(10);

  expect(window.__kernelcodeMotion).toHaveLength(1);
});
