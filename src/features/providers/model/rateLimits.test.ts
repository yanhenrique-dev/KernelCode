import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clampUsedPercent,
  exhaustedWindowResetAt,
  formatRateLimitWindowChipLabel,
  formatResetCountdown,
  formatResetDuration,
  formatUsagePercent,
  formatWindowLabel,
  idleRateLimits,
  parseServiceUsageLimits,
  parseResetTimestamp,
  rateLimitWindowTooltip,
  usagePercentPair,
} from "./rateLimits";

describe("formatWindowLabel", () => {
  it("uses the compact 5h / wk labels", () => {
    expect(formatWindowLabel(300)).toBe("5h");
    expect(formatWindowLabel(10_080)).toBe("wk");
    expect(formatWindowLabel(60)).toBe("1h");
    expect(formatWindowLabel(45)).toBe("45m");
    expect(formatWindowLabel(1_440)).toBe("1d");
  });
});

describe("formatResetDuration", () => {
  it("rounds up to whole units, matching the OpenCode dashboard", () => {
    expect(formatResetDuration(47 * 60_000)).toBe("47m");
    expect(formatResetDuration(47 * 60_000 + 20_000)).toBe("48m");
    expect(formatResetDuration(3 * 3_600_000 + 54 * 60_000)).toBe("3h 54m");
    expect(formatResetDuration(3 * 3_600_000 + 54 * 60_000 + 20_000)).toBe(
      "3h 55m",
    );
    expect(formatResetDuration(3 * 3_600_000)).toBe("3h");
    expect(formatResetDuration(6 * 86_400_000 + 7 * 3_600_000)).toBe("6d 7h");
    expect(formatResetDuration(2 * 86_400_000)).toBe("2d");
  });

  it("reports an expired window as now", () => {
    expect(formatResetDuration(0)).toBe("now");
    expect(formatResetDuration(-1_000)).toBe("now");
  });
});

describe("formatResetCountdown", () => {
  it("prefixes remaining time", () => {
    expect(formatResetCountdown(2 * 3_600_000 + 33 * 60_000)).toBe(
      "Resets in 2h 33m",
    );
    expect(formatResetCountdown(0)).toBe("Resets now");
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Portuguese rate-limit labels", () => {
  it("translates tooltip words and compact units", () => {
    const store = new Map([["kernelcode.locale", "pt-BR"]]);
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
    });
    const now = Date.parse("2026-08-27T08:00:00Z");
    expect(
      rateLimitWindowTooltip(
        { usedPercent: 42.4, windowMinutes: 300, resetsAt: null },
        now,
      ),
    ).toBe("42% usado · janela de 5h");
    expect(formatResetDuration(2 * 3_600_000 + 33 * 60_000)).toBe("2h 33min");
    expect(formatWindowLabel(45)).toBe("45min");
  });
});

describe("formatRateLimitWindowChipLabel", () => {
  const now = Date.parse("2026-08-27T08:00:00Z");

  it("prefers remaining time when resetsAt is known", () => {
    expect(
      formatRateLimitWindowChipLabel(
        {
          usedPercent: 42,
          windowMinutes: 300,
          resetsAt: now + 2 * 3_600_000 + 33 * 60_000,
        },
        now,
      ),
    ).toBe("2h 33m");
  });

  it("falls back to the window size when no reset timestamp exists", () => {
    expect(
      formatRateLimitWindowChipLabel(
        { usedPercent: 42, windowMinutes: 300, resetsAt: null },
        now,
      ),
    ).toBe("5h");
    expect(
      formatRateLimitWindowChipLabel(
        { usedPercent: 41, windowMinutes: 10_080, resetsAt: null },
        now,
      ),
    ).toBe("wk");
  });
});

describe("formatUsagePercent", () => {
  it("rounds to a whole percent", () => {
    expect(formatUsagePercent(58.4)).toBe("58%");
    expect(formatUsagePercent(58.6)).toBe("59%");
    expect(clampUsedPercent(140)).toBe(100);
  });
});

describe("usagePercentPair", () => {
  it("always sums used and remaining to 100", () => {
    expect(usagePercentPair(23.4)).toEqual({ used: 23, remaining: 77 });
    expect(usagePercentPair(23.5)).toEqual({ used: 24, remaining: 76 });
    expect(usagePercentPair(0)).toEqual({ used: 0, remaining: 100 });
    expect(usagePercentPair(100)).toEqual({ used: 100, remaining: 0 });
    expect(usagePercentPair(140)).toEqual({ used: 100, remaining: 0 });
  });
});

describe("exhaustedWindowResetAt", () => {
  it("returns the latest reset among spent windows", () => {
    const limits = {
      ...idleRateLimits("opencode"),
      session: { usedPercent: 100, windowMinutes: 300, resetsAt: 2_000 },
      weekly: { usedPercent: 100, windowMinutes: 10_080, resetsAt: 9_000 },
    };
    expect(exhaustedWindowResetAt(limits)).toBe(9_000);
  });

  it("ignores windows with room left", () => {
    const limits = {
      ...idleRateLimits("opencode"),
      session: { usedPercent: 100, windowMinutes: 300, resetsAt: 2_000 },
      weekly: { usedPercent: 40, windowMinutes: 10_080, resetsAt: 9_000 },
    };
    expect(exhaustedWindowResetAt(limits)).toBe(2_000);
    expect(exhaustedWindowResetAt(idleRateLimits("opencode"))).toBeNull();
  });
});

describe("parseResetTimestamp", () => {
  it("treats small numbers as unix seconds", () => {
    expect(parseResetTimestamp(1_738_425_600)).toBe(1_738_425_600_000);
  });

  it("keeps millisecond epochs", () => {
    expect(parseResetTimestamp(1_738_425_600_000)).toBe(1_738_425_600_000);
  });

  it("parses ISO strings", () => {
    expect(parseResetTimestamp("2026-08-27T12:00:00.000Z")).toBe(
      Date.parse("2026-08-27T12:00:00.000Z"),
    );
  });
});

describe("parseServiceUsageLimits", () => {
  it("maps rolling/weekly/monthly meters with reset times", () => {
    const now = Date.now();
    const limits = parseServiceUsageLimits({
      workspace: { id: "ws_1", usageURL: "https://opencode.ai/go" },
      go: {
        rolling: { percent: 42, limited: false, resetsAt: now + 3_600_000 },
        weekly: { percent: 30, limited: false, resetsAt: now + 86_400_000 },
        monthly: {
          percent: 12,
          limited: false,
          resetsAt: now + 10 * 86_400_000,
        },
      },
      budgets: [],
    });
    expect(limits.provider).toBe("opencode");
    expect(limits.session?.usedPercent).toBe(42);
    expect(limits.session?.windowMinutes).toBe(300);
    expect(limits.weekly?.usedPercent).toBe(30);
    expect(limits.weekly?.windowMinutes).toBe(10_080);
    expect(limits.monthly?.usedPercent).toBe(12);
    expect(limits.monthly?.windowMinutes).toBe(43_200);
    expect(limits.session?.resetsAt).toBe(now + 3_600_000);
  });

  it("drops malformed meters instead of claiming usage", () => {
    const limits = parseServiceUsageLimits({
      go: {
        rolling: { percent: 5, limited: false, resetsAt: 1_700_000_000_000 },
        weekly: { limited: true },
        monthly: "nope",
      },
    });
    expect(limits.session?.usedPercent).toBe(5);
    expect(limits.weekly).toBeNull();
    expect(limits.monthly).toBeNull();
  });
});

describe("rateLimitWindowTooltip", () => {
  it("includes used percent and remaining time", () => {
    const now = Date.parse("2026-08-27T08:00:00Z");
    expect(
      rateLimitWindowTooltip(
        {
          usedPercent: 42.4,
          windowMinutes: 300,
          resetsAt: now + 2 * 3_600_000 + 33 * 60_000,
        },
        now,
      ),
    ).toBe("42% used · Resets in 2h 33m");
  });

  it("clamps used percent", () => {
    expect(
      rateLimitWindowTooltip(
        { usedPercent: 42.4, windowMinutes: 300, resetsAt: null },
        0,
      ),
    ).toBe("42% used · 5h window");
    expect(
      rateLimitWindowTooltip(
        { usedPercent: 140, windowMinutes: 300, resetsAt: null },
        0,
      ),
    ).toBe("100% used · 5h window");
  });
});
