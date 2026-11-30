import { expect, it } from "vitest";
import { formatElapsed } from "./duration";

it("keeps seconds under a minute", () => {
  expect(formatElapsed(0)).toBe("1s");
  expect(formatElapsed(38_000)).toBe("38s");
  expect(formatElapsed(59_400)).toBe("59s");
});

it("uses minutes and seconds under an hour", () => {
  expect(formatElapsed(60_000)).toBe("1m");
  expect(formatElapsed(72_000)).toBe("1m 12s");
  expect(formatElapsed((59 * 60 + 59) * 1000)).toBe("59m 59s");
});

it("rolls into hours instead of counting minutes", () => {
  expect(formatElapsed(60 * 60_000)).toBe("1h");
  expect(formatElapsed((61 * 60 + 4) * 1000)).toBe("1h 1m");
  expect(formatElapsed((73 * 60 + 8) * 1000)).toBe("1h 13m");
});

it("falls back to one second for an unmeasurable span", () => {
  expect(formatElapsed(Number.NaN)).toBe("1s");
  expect(formatElapsed(Number.POSITIVE_INFINITY)).toBe("1s");
});
