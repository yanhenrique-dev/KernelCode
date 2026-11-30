import { describe, expect, it } from "vitest";
import { projectPathBusy } from "./projectPathBusy";

describe("projectPathBusy", () => {
  it("matches the project path with the same normalization as the rail", () => {
    expect(projectPathBusy(["/work/app/", "/work/other"], "/work/app")).toBe(
      true,
    );
  });

  it("does not mark unrelated projects busy", () => {
    expect(projectPathBusy(["/work/app"], "/work/other")).toBe(false);
    expect(projectPathBusy(undefined, "/work/app")).toBe(false);
    expect(projectPathBusy([], "/work/app")).toBe(false);
  });
});
