import { expect, it } from "vitest";

import {
  COMPACT_THRESHOLD_RATIO,
  contextBreakdown,
  contextCacheHitPercent,
  contextCacheRead,
  contextCompactThreshold,
  contextPercentLabel,
  contextRemaining,
  formatExactTokens,
  formatTokens,
  mergeContextUsage,
} from "./contextUsage";

it("shows the exact window so rounded K values do not look larger than it", () => {
  expect(formatTokens(1_048_576)).toBe("1M");
  expect(formatTokens(425_000)).toBe("425K");
  expect(formatTokens(1_500_000, "pt-BR")).toBe("1,5M");
  expect(formatTokens(1_500_000, "en")).toBe("1.5M");
  expect(formatExactTokens(1_048_576, "pt-BR")).toBe("1.048.576");
  expect(formatExactTokens(1_048_576, "en")).toBe("1,048,576");
});

it("keeps the one-decimal percentage in the locale's decimal separator", () => {
  const usage = { used: 243_163, window: 1_048_576 };
  expect(contextPercentLabel(usage, "pt-BR")).toBe("23,2");
  expect(contextPercentLabel(usage, "en")).toBe("23.2");
});

it("merges the new cacheWrite and reasoning fields like the legacy breakdown", () => {
  const previous = {
    used: 100,
    window: 1000,
    prompt: 500,
    cached: 200,
    generated: 100,
    cacheWrite: 40,
    reasoning: 30,
  };
  // A new level replaces `used` but keeps the last known split.
  expect(mergeContextUsage(previous, { used: 120 })).toEqual({
    ...previous,
    used: 120,
  });
  // A fresh reading replaces each field it carries, including zero values.
  expect(
    mergeContextUsage(previous, { used: 130, cacheWrite: 0, reasoning: 12 }),
  ).toEqual({
    used: 130,
    window: 1000,
    prompt: 500,
    cached: 200,
    generated: 100,
    cacheWrite: 0,
    reasoning: 12,
  });
  // Estimates still describe only the reading that carried them.
  expect(mergeContextUsage(previous, { estimated: true }).estimated).toBe(true);
  expect(mergeContextUsage({ used: 1, estimated: true }, { used: 2 })).toEqual({
    used: 2,
  });
});

it("clamps the new breakdown fields without changing the legacy totals", () => {
  const breakdown = contextBreakdown({
    used: 100,
    prompt: 500,
    cached: 400,
    generated: 90,
    cacheWrite: 120,
    reasoning: 30,
  });
  expect(breakdown).toEqual({
    prompt: 500,
    cached: 400,
    generated: 90,
    cacheWrite: 120,
    reasoning: 30,
  });
  // Invalid or negative values become zero, and the legacy cache total is
  // still capped at the prompt size.
  expect(
    contextBreakdown({
      used: 10,
      prompt: 100,
      cached: 200,
      generated: Number.NaN,
      cacheWrite: -5,
      reasoning: Number.NaN,
    }),
  ).toEqual({
    prompt: 100,
    cached: 100,
    generated: 0,
    cacheWrite: 0,
    reasoning: 0,
  });
  expect(contextBreakdown({ used: 10 })).toBeNull();
});

it("derives cache reads and hit percentage from the legacy total", () => {
  expect(
    contextCacheRead({ used: 100, cached: 500, cacheWrite: 120 }),
  ).toBe(380);
  // Old readings have no write split, so the whole total is a read.
  expect(contextCacheRead({ used: 100, cached: 500 })).toBe(500);
  // Inconsistent or missing data never yields a negative hit count.
  expect(contextCacheRead({ used: 100, cached: 100, cacheWrite: 150 })).toBe(0);
  expect(contextCacheRead({ used: 100 })).toBeUndefined();
  expect(contextCacheRead(undefined)).toBeUndefined();

  const usage = {
    used: 600,
    prompt: 500,
    cached: 500,
    cacheWrite: 120,
  };
  expect(contextCacheHitPercent(usage)).toBe(76);
  expect(contextCacheHitPercent({ used: 1, prompt: 500, cached: 500 })).toBe(
    100,
  );
  expect(contextCacheHitPercent({ used: 1, prompt: 0, cached: 500 })).toBeNull();
  expect(contextCacheHitPercent({ used: 1, prompt: 500 })).toBeNull();
});

it("computes remaining headroom and the compact threshold", () => {
  expect(contextRemaining({ used: 200, window: 1000 })).toBe(800);
  // A level above the window is clamped to zero rather than going negative.
  expect(contextRemaining({ used: 1200, window: 1000 })).toBe(0);
  expect(contextRemaining({ used: 200 })).toBeUndefined();
  expect(contextRemaining(undefined)).toBeUndefined();

  expect(COMPACT_THRESHOLD_RATIO).toBe(0.85);
  expect(contextCompactThreshold({ used: 1, window: 1000 })).toBe(850);
  expect(contextCompactThreshold({ used: 1, window: 1048576 })).toBe(891290);
  expect(contextCompactThreshold({ used: 1 })).toBeUndefined();
  expect(contextCompactThreshold(undefined)).toBeUndefined();
});
