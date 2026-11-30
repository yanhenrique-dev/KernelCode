import { describe, expect, it } from "vitest";
import { reanchorTranscriptOffset } from "./transcriptViewport";

describe("reanchorTranscriptOffset", () => {
  it("rides the reading offset when the composer grows over the bottom", () => {
    expect(reanchorTranscriptOffset(400, 2_000, 100)).toBe(500);
  });

  it("does not scroll past the end of the transcript", () => {
    expect(reanchorTranscriptOffset(1_990, 2_000, 100)).toBe(2_000);
  });

  it("hands the bottom edge back when the composer shrinks", () => {
    expect(reanchorTranscriptOffset(500, 2_000, -100)).toBe(400);
  });

  it("refuses to read into the scroll head when handing back", () => {
    expect(reanchorTranscriptOffset(50, 2_000, -100)).toBe(0);
  });

  it("stays put when the viewport did not change", () => {
    expect(reanchorTranscriptOffset(400, 2_000, 0)).toBe(400);
  });
});
