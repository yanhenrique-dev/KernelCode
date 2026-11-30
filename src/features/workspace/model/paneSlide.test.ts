import { describe, expect, it } from "vitest";
import { slideColumnWidths } from "./paneSlide";

// A 1613px workspace, one split: the transcript lane loses the 48px gutter.
const close = {
  columnNow: 896,
  laneNow: 952,
  paneNow: 1_000,
  paneOld: 600,
  maxWidth: 896,
};

describe("slideColumnWidths", () => {
  it("grows the column from the width its pane had when a file closes", () => {
    expect(slideColumnWidths(close)).toEqual({ from: 552, to: 896 });
  });

  it("shrinks it the same way when a file opens", () => {
    expect(
      slideColumnWidths({
        columnNow: 552,
        laneNow: 552,
        paneNow: 600,
        paneOld: 1_000,
        maxWidth: 896,
      }),
    ).toEqual({ from: 896, to: 552 });
  });

  it("does nothing when both panes already fit the column's max", () => {
    expect(
      slideColumnWidths({
        columnNow: 896,
        laneNow: 1_352,
        paneNow: 1_400,
        paneOld: 1_200,
        maxWidth: 896,
      }),
    ).toBeNull();
  });

  it("does nothing for a split that only changes the height", () => {
    expect(slideColumnWidths({ ...close, paneOld: 1_000 })).toBeNull();
  });

  it("ignores a layout it cannot measure", () => {
    expect(slideColumnWidths({ ...close, paneNow: 0 })).toBeNull();
    expect(slideColumnWidths({ ...close, laneNow: 0 })).toBeNull();
  });
});
