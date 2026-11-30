import { beforeEach, describe, expect, it } from "vitest";
import {
  createProjectStepBuffer,
  type ProjectStepBuffer,
} from "./projectStep";

let step: ProjectStepBuffer;

beforeEach(() => {
  step = createProjectStepBuffer();
});

describe("project step handshake", () => {
  it("carries the direction of the next step", () => {
    step.note("/project/next", 1);

    expect(step.take()).toEqual({
      to: "/project/next",
      direction: 1,
    });
    expect(step.take()).toBeNull();
  });

  it("marks a backwards step", () => {
    step.note("/project/previous", -1);

    expect(step.take()).toEqual({
      to: "/project/previous",
      direction: -1,
    });
  });

  it("returns null when no step is pending", () => {
    expect(step.take()).toBeNull();
  });
});
