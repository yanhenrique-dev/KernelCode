import { describe, expect, it } from "vitest";
import type { Translate } from "../../shared/lib/locale";
import { sessionAgeLabel } from "./sessionAge";

const tr: Translate = (key) => key;
const DAY_MS = 24 * 60 * 60 * 1000;

const now = new Date(2026, 10, 6, 12, 0, 0).getTime();

describe("sessionAgeLabel", () => {
  it("groups today's sessions", () => {
    expect(sessionAgeLabel(now - 60 * 60 * 1000, now, tr)).toBe(
      "transcript.today",
    );
    expect(
      sessionAgeLabel(new Date(2026, 10, 6, 0, 0, 0).getTime(), now, tr),
    ).toBe("transcript.today");
  });

  it("groups yesterday separately", () => {
    expect(sessionAgeLabel(now - DAY_MS, now, tr)).toBe("transcript.yesterday");
  });

  it("keeps the last seven days together", () => {
    expect(sessionAgeLabel(now - 3 * DAY_MS, now, tr)).toBe(
      "shell.filters.last_7_days",
    );
  });

  it("falls back to older", () => {
    expect(sessionAgeLabel(now - 8 * DAY_MS, now, tr)).toBe(
      "shell.sidebar.older",
    );
  });
});
