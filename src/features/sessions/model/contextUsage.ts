/**
 * How much of the model context window the session is currently occupying.
 *
 * This is a level, not a running total: every harness reports the size of the
 * prompt it just sent, so the newest reading replaces the previous one. That
 * keeps compaction free — once the harness compacts, its next report is simply
 * smaller.
 */
import { t as enT, type Translate } from "../../../shared/lib/locale";

const enTranslate: Translate = (key, vars) => enT("en", key, vars);

export type ContextUsage = {
  /** Tokens in the context window as of the last request. */
  used: number;
  /** Context window for the active model, when the harness reports one. */
  window?: number;
  /** Prompt tokens sent in the last request: input plus cache reads/writes. */
  prompt?: number;
  /** Prompt tokens the provider served from its cache. */
  cached?: number;
  /** Output and reasoning tokens produced by the last request. */
  generated?: number;
  /**
   * True when the level was estimated from a compaction rather than measured
   * from a provider response. The next measured reading clears it.
   */
  estimated?: boolean;
  /** Cache write tokens in the last request, split out of legacy `cached`. */
  cacheWrite?: number;
  /** Reasoning tokens in the last request, split out of legacy `generated`. */
  reasoning?: number;
};

export type ContextBreakdown = {
  prompt: number;
  cached: number;
  generated: number;
  cacheWrite: number;
  reasoning: number;
};

/** Fraction of the window in use, or null when the window is unknown. */
export function contextRatio(usage: ContextUsage | undefined): number | null {
  if (!usage || !usage.window || usage.window <= 0) return null;
  if (!Number.isFinite(usage.used) || usage.used < 0) return null;
  return Math.min(1, usage.used / usage.window);
}

/** Percent with one decimal at most, localized: 16%, 13,5%. */
export function contextPercentLabel(
  usage: ContextUsage | undefined,
  locale = "en",
): string | null {
  const ratio = contextRatio(usage);
  if (ratio === null) return null;
  return new Intl.NumberFormat(locale, {
    maximumFractionDigits: 1,
  }).format(ratio * 100);
}

/** Prompt, cache and generation split of the last request, when reported. */
export function contextBreakdown(
  usage: ContextUsage | undefined,
): ContextBreakdown | null {
  if (!usage || usage.prompt === undefined || !Number.isFinite(usage.prompt)) {
    return null;
  }
  const clamp = (value: number | undefined) =>
    value !== undefined && Number.isFinite(value) && value > 0 ? value : 0;
  return {
    prompt: Math.max(0, usage.prompt),
    // Legacy totals stay intact for existing consumers; the new fields only
    // expose the parts that the minimal meter needs to show separately.
    cached: Math.min(clamp(usage.cached), Math.max(0, usage.prompt)),
    generated: clamp(usage.generated),
    cacheWrite: clamp(usage.cacheWrite),
    reasoning: clamp(usage.reasoning),
  };
}

/**
 * Cache reads behind the legacy `cached` total.
 *
 * Providers report reads together with writes, so subtracting the separately
 * reported writes recovers the hit count without changing older readings.
 */
export function contextCacheRead(
  usage: ContextUsage | undefined,
): number | undefined {
  if (!usage || usage.cached === undefined || !Number.isFinite(usage.cached)) {
    return undefined;
  }
  const { cacheWrite } = usage;
  if (cacheWrite === undefined || !Number.isFinite(cacheWrite)) {
    return usage.cached;
  }
  return Math.max(0, usage.cached - cacheWrite);
}

/** Share of the prompt served from cache, or null when it cannot be measured. */
export function contextCacheHitPercent(
  usage: ContextUsage | undefined,
): number | null {
  if (!usage || usage.prompt === undefined || !(usage.prompt > 0)) {
    return null;
  }
  const cacheRead = contextCacheRead(usage);
  if (cacheRead === undefined) return null;
  return (cacheRead / usage.prompt) * 100;
}

/** Compact token count for chrome: 980, 176K, 1.2M (1,2M in pt-BR). */
export function formatTokens(count: number, locale = "en"): string {
  if (!Number.isFinite(count) || count < 0) return "0";
  const compact = (value: number) =>
    new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value);
  if (count < 1000) return compact(Math.round(count));
  if (count < 1_000_000) {
    const thousands = count / 1000;
    return `${compact(thousands < 10 ? thousands : Math.round(thousands))}K`;
  }
  const millions = count / 1_000_000;
  return `${compact(millions < 10 ? millions : Math.round(millions))}M`;
}

/**
 * Exact, locale-grouped count. A binary window (1,048,576) rendered by
 * `formatTokens` as "1M" makes the compact "244K + 805K" look larger than the
 * window because of rounding; the detail line shows the real denominator.
 */
export function formatExactTokens(count: number, locale = "en"): string {
  if (!Number.isFinite(count) || count < 0) return "0";
  return new Intl.NumberFormat(locale).format(count);
}

/** Two-line hover text: "69% context used" over "176K / 256K tokens". */
export function contextTooltip(
  usage: ContextUsage,
  tr: Translate = enTranslate,
  locale = "en",
): {
  headline: string;
  detail: string;
} {
  const percent = contextPercentLabel(usage, locale);
  return {
    headline:
      percent === null
        ? tr("context.used_none")
        : tr("context.used_percent", { percent }),
    detail: usage.window
      ? tr("context.detail_window", {
          used: formatTokens(usage.used, locale),
          window: formatExactTokens(usage.window, locale),
        })
      : tr("context.detail_tokens", { used: formatTokens(usage.used, locale) }),
  };
}

/** Headroom left in the window, or undefined when the window is unknown. */
export function contextRemaining(
  usage: ContextUsage | undefined,
): number | undefined {
  if (
    !usage ||
    usage.window === undefined ||
    usage.window <= 0 ||
    !Number.isFinite(usage.used)
  ) {
    return undefined;
  }
  return Math.max(0, usage.window - usage.used);
}

/** Level at which a compact popover suggests compaction. */
export const COMPACT_THRESHOLD_RATIO = 0.85;

export function contextCompactThreshold(
  usage: ContextUsage | undefined,
): number | undefined {
  if (!usage || usage.window === undefined || usage.window <= 0) {
    return undefined;
  }
  return Math.round(usage.window * COMPACT_THRESHOLD_RATIO);
}

/**
 * Merge a fresh reading into what we already know.
 *
 * Harnesses split the two halves across different messages — some report the
 * window only on the turn `result`, well after the first usage arrives — so a
 * reading without a window keeps the last known one. The breakdown travels
 * with the level: once a turn reports it, a later level-only reading keeps it.
 * An estimate is different: it only describes the reading that carried it, so
 * the next measured event drops the flag.
 */
export function mergeContextUsage(
  previous: ContextUsage | undefined,
  next: {
    used?: number;
    window?: number;
    prompt?: number;
    cached?: number;
    generated?: number;
    estimated?: boolean;
    cacheWrite?: number;
    reasoning?: number;
  },
): ContextUsage {
  const used = next.used ?? previous?.used ?? 0;
  const window = next.window ?? previous?.window;
  const prompt = next.prompt ?? previous?.prompt;
  const cached = next.cached ?? previous?.cached;
  const generated = next.generated ?? previous?.generated;
  const cacheWrite = next.cacheWrite ?? previous?.cacheWrite;
  const reasoning = next.reasoning ?? previous?.reasoning;
  return {
    used,
    ...(window ? { window } : {}),
    ...(prompt !== undefined ? { prompt } : {}),
    ...(cached !== undefined ? { cached } : {}),
    ...(generated !== undefined ? { generated } : {}),
    ...(cacheWrite !== undefined ? { cacheWrite } : {}),
    ...(reasoning !== undefined ? { reasoning } : {}),
    ...(next.estimated === true ? { estimated: true } : {}),
  };
}

/**
 * Forget the window while keeping the level.
 *
 * The window is a property of the model, so switching models invalidates it.
 * The level still roughly holds — it describes the transcript, not the model —
 * and the next turn re-reports both.
 */
export function dropContextWindow(
  usage: ContextUsage | undefined,
): ContextUsage | undefined {
  if (!usage) return undefined;
  const { window: _window, ...rest } = usage;
  return rest;
}
