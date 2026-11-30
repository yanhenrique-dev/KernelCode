import { loadLocale, t as translate } from "../../../shared/lib/locale";

export type RateLimitProvider = "opencode";

export type RateLimitStatus =
  "idle" | "fetching" | "ok" | "error" | "unavailable";

export type RateLimitWindow = {
  /** Percentage of the window consumed (0–100). */
  usedPercent: number;
  /** Window duration in minutes: 300 (5h) or 10080 (7d). */
  windowMinutes: number;
  /** Unix ms timestamp when the window resets, if known. */
  resetsAt: number | null;
};

export type ProviderRateLimits = {
  provider: RateLimitProvider;
  session: RateLimitWindow | null;
  weekly: RateLimitWindow | null;
  monthly: RateLimitWindow | null;
  updatedAt: number;
  error: string | null;
  status: RateLimitStatus;
  /** The window can be re-read: a service that was not up yet, or a login. */
  retryable?: boolean;
};

export const SESSION_WINDOW_MINUTES = 300;
export const DAILY_WINDOW_MINUTES = 1_440;
export const WEEKLY_WINDOW_MINUTES = 10_080;
export const MONTHLY_WINDOW_MINUTES = 43_200;
export const RATE_LIMIT_POLL_MS = 15 * 60_000;
export const RATE_LIMIT_MIN_REFETCH_MS = 5 * 60_000;

export function idleRateLimits(
  provider: RateLimitProvider,
): ProviderRateLimits {
  return {
    provider,
    session: null,
    weekly: null,
    monthly: null,
    updatedAt: 0,
    error: null,
    status: "idle",
  };
}

export function fetchingRateLimits(
  provider: RateLimitProvider,
  previous?: ProviderRateLimits | null,
): ProviderRateLimits {
  if (previous && (previous.session || previous.weekly || previous.monthly)) {
    return { ...previous, status: "fetching" };
  }
  return {
    provider,
    session: previous?.session ?? null,
    weekly: previous?.weekly ?? null,
    monthly: previous?.monthly ?? null,
    updatedAt: previous?.updatedAt ?? 0,
    error: null,
    status: "fetching",
  };
}

export function unavailableRateLimits(
  provider: RateLimitProvider,
  error: string,
  retryable = false,
): ProviderRateLimits {
  return {
    provider,
    session: null,
    weekly: null,
    monthly: null,
    updatedAt: Date.now(),
    error,
    status: "unavailable",
    ...(retryable ? { retryable: true } : {}),
  };
}

export function errorRateLimits(
  provider: RateLimitProvider,
  error: string,
  previous?: ProviderRateLimits | null,
): ProviderRateLimits {
  if (previous && (previous.session || previous.weekly || previous.monthly)) {
    return {
      ...previous,
      error,
      status: "error",
      updatedAt: Date.now(),
    };
  }
  return {
    provider,
    session: null,
    weekly: null,
    monthly: null,
    updatedAt: Date.now(),
    error,
    status: "error",
  };
}

export function clampUsedPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, value));
}

export type UsagePercentPair = {
  used: number;
  remaining: number;
};

/**
 * One rounded pair for every surface. Rounding used and remaining
 * independently can print 23% used with 77% remaining but also 24% used
 * with 77% remaining; deriving the complement keeps them summing to 100.
 */
export function usagePercentPair(usedPercent: number): UsagePercentPair {
  const used = Math.round(clampUsedPercent(usedPercent));
  return { used, remaining: 100 - used };
}

export function formatUsagePercent(usedPercent: number): string {
  return `${usagePercentPair(usedPercent).used}%`;
}

export function formatWindowLabel(windowMinutes: number): string {
  if (windowMinutes === WEEKLY_WINDOW_MINUTES) return "wk";
  if (windowMinutes === MONTHLY_WINDOW_MINUTES) return "mo";
  if (windowMinutes === SESSION_WINDOW_MINUTES) return "5h";
  if (windowMinutes === 60) return "1h";
  if (windowMinutes < 60)
    return translate(loadLocale(), "time.minutes_short", {
      count: windowMinutes,
    });
  if (windowMinutes % (60 * 24 * 7) === 0) {
    return `${windowMinutes / (60 * 24 * 7)}wk`;
  }
  if (windowMinutes % (60 * 24) === 0) {
    return `${windowMinutes / (60 * 24)}d`;
  }
  if (windowMinutes % 60 === 0) return `${windowMinutes / 60}h`;
  return translate(loadLocale(), "time.minutes_short", {
    count: windowMinutes,
  });
}

export function formatResetDuration(ms: number): string {
  if (ms <= 0) return translate(loadLocale(), "time.now");
  // The OpenCode dashboard rounds the countdown up: with 1h 40m 20s left it
  // reads 1h 41m. Flooring here made every minute-bearing window read one
  // minute earlier than the dashboard.
  const totalMins = Math.ceil(ms / 60_000);
  if (totalMins < 60)
    return translate(loadLocale(), "time.minutes_short", {
      count: totalMins,
    });
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hours >= 24) {
    const days = Math.floor(hours / 24);
    const remHours = hours % 24;
    const dayLabel = translate(loadLocale(), "time.days_short", {
      count: days,
    });
    return remHours > 0
      ? `${dayLabel} ${translate(loadLocale(), "time.hours_short", { count: remHours })}`
      : dayLabel;
  }
  return mins > 0
    ? `${translate(loadLocale(), "time.hours_short", { count: hours })} ${translate(loadLocale(), "time.minutes_short", { count: mins })}`
    : translate(loadLocale(), "time.hours_short", { count: hours });
}

export function formatResetCountdown(ms: number): string {
  if (ms <= 0) return translate(loadLocale(), "picker.usage.resets_now");
  return translate(loadLocale(), "picker.usage.resets_in", {
    duration: formatResetDuration(ms),
  });
}

/**
 * Status-bar chip label. Prefer remaining time when resetsAt is known;
 * fall back to the fixed window size otherwise.
 */
export function formatRateLimitWindowChipLabel(
  window: RateLimitWindow,
  now = Date.now(),
): string {
  if (window.resetsAt != null) {
    return formatResetDuration(window.resetsAt - now);
  }
  return formatWindowLabel(window.windowMinutes);
}

export function rateLimitWindowTooltip(
  window: RateLimitWindow,
  now = Date.now(),
): string {
  const { used } = usagePercentPair(window.usedPercent);
  const usage = translate(loadLocale(), "picker.usage.used_pct", {
    pct: `${used}%`,
  });
  if (window.resetsAt == null) {
    return `${usage} · ${translate(loadLocale(), "picker.usage.window_label", {
      window: formatWindowLabel(window.windowMinutes),
    })}`;
  }
  return `${usage} · ${formatResetCountdown(window.resetsAt - now)}`;
}

/** When a used-up window resets; the later one when several are spent. */
export function exhaustedWindowResetAt(
  limits: ProviderRateLimits,
): number | null {
  let latest: number | null = null;
  for (const window of [limits.session, limits.weekly, limits.monthly]) {
    if (!window || window.usedPercent < 100 || window.resetsAt == null)
      continue;
    latest = Math.max(latest ?? 0, window.resetsAt);
  }
  return latest;
}

export function parseResetTimestamp(value: unknown): number | null {
  if (typeof value === "number") {
    return normalizeEpochMs(value);
  }
  if (typeof value !== "string" || value.trim() === "") return null;
  const numeric = Number(value);
  if (Number.isFinite(numeric) && value.trim() !== "") {
    return normalizeEpochMs(numeric);
  }
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? null : parsed;
}

function normalizeEpochMs(value: number): number | null {
  if (!Number.isFinite(value) || value <= 0) return null;
  // 1e10 sits between seconds-epoch (<2286) and millisecond-epoch (>2001).
  return value > 10_000_000_000 ? value : value * 1000;
}

export function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value != null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/**
 * Parse the local service payload behind `GET /api/experimental/usage/limits`
 * (`UsageLimits.Info.go`): three meters keyed `rolling`, `weekly` and
 * `monthly`, each `{ percent, limited, resetsAt }`, where `resetsAt` is a
 * Unix epoch in milliseconds. `percent` is the percent used, matching the
 * Go dashboard.
 */
export function parseServiceUsageLimits(value: unknown): ProviderRateLimits {
  const rec = asRecord(value);
  const go = asRecord(rec?.go);
  return {
    provider: "opencode",
    session: mapServiceMeter(go?.rolling, SESSION_WINDOW_MINUTES),
    weekly: mapServiceMeter(go?.weekly, WEEKLY_WINDOW_MINUTES),
    monthly: mapServiceMeter(go?.monthly, MONTHLY_WINDOW_MINUTES),
    updatedAt: Date.now(),
    error: null,
    status: "ok",
  };
}

function mapServiceMeter(
  raw: unknown,
  windowMinutes: number,
): RateLimitWindow | null {
  const rec = asRecord(raw);
  if (!rec) return null;
  const usedPercent = numberField(rec, "percent");
  if (usedPercent == null) return null;
  return {
    usedPercent: clampUsedPercent(usedPercent),
    windowMinutes,
    resetsAt: parseResetTimestamp(rec.resetsAt),
  };
}

function numberField(rec: Record<string, unknown>, key: string): number | null {
  const value = rec[key];
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}
