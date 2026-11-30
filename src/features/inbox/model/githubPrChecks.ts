import { inboxInvoke } from "./inboxBridge";
import { t as enT, type Translate } from "../../../shared/lib/locale";

const enTranslate: Translate = (key, vars) => enT("en", key, vars);

const GITHUB_JOB_URL =
  /^(?:actions\/runs\/\d+\/job|runs\/\d+\/jobs)\/([1-9]\d*)\/?$/;

export type GithubPrCheckState =
  "pass" | "fail" | "pending" | "skipping" | "cancel" | "unknown";

export type GithubPrCheck = {
  name: string;
  workflow: string;
  state: GithubPrCheckState;
  url: string | null;
  startedAt: string | null;
  completedAt: string | null;
};

export type GithubPrChecks = {
  headOid: string;
  checks: GithubPrCheck[];
};

export type GithubCheckDetails = {
  steps: {
    name: string;
    state: GithubPrCheckState;
    startedAt: string | null;
    completedAt: string | null;
  }[];
  annotations: { path: string; line: number; message: string; level: string }[];
  notice: string | null;
};

export function githubActionsJobId(
  url: string | null,
  repo: string,
): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.origin !== "https://github.com") return null;
    const prefix = `/${repo}/`;
    if (!parsed.pathname.toLowerCase().startsWith(prefix.toLowerCase()))
      return null;
    const path = parsed.pathname.slice(prefix.length);
    return GITHUB_JOB_URL.exec(path)?.[1] ?? null;
  } catch {
    return null;
  }
}

export function fetchGithubCheckDetails(
  cwd: string,
  repo: string,
  jobId: string,
): Promise<GithubCheckDetails> {
  return inboxInvoke<GithubCheckDetails>("git_github_check_details", {
    cwd,
    repo,
    jobId,
  });
}

/** Backend owns the GitHub run/conclusion → state mapping; this only transports it. */
export function fetchGithubPrChecks(
  cwd: string,
  repo: string,
  number: number,
): Promise<GithubPrChecks> {
  return inboxInvoke<GithubPrChecks>("git_github_pr_checks", {
    cwd,
    repo,
    number,
  });
}

export const CHECK_STATES: readonly GithubPrCheckState[] = [
  "fail",
  "pending",
  "cancel",
  "unknown",
  "pass",
  "skipping",
];

const CHECK_STATE_KEYS: Record<
  GithubPrCheckState,
  { key: Parameters<Translate>[0]; label: Parameters<Translate>[0] }
> = {
  pass: { key: "checks.state.passed_other", label: "checks.state.b.passed" },
  fail: { key: "checks.state.failed_other", label: "checks.state.b.failed" },
  pending: {
    key: "checks.state.pending_other",
    label: "checks.state.b.pending",
  },
  cancel: { key: "checks.state.cancel_other", label: "checks.state.b.cancel" },
  unknown: {
    key: "checks.state.unknown_other",
    label: "checks.state.b.unknown",
  },
  skipping: {
    key: "checks.state.skipping_other",
    label: "checks.state.b.skipping",
  },
};

/** Backend states are untyped at the transport boundary; an unknown one must not crash the view. */
function checkStateKeys(state: GithubPrCheckState) {
  return CHECK_STATES.includes(state)
    ? CHECK_STATE_KEYS[state]
    : CHECK_STATE_KEYS.unknown;
}

export function checkStateLabel(
  state: GithubPrCheckState,
  tr: Translate = enTranslate,
): string {
  return tr(checkStateKeys(state).label);
}

/** Group checks by outcome; the sort is stable so each group keeps its arrival order. */
export function sortChecks(checks: readonly GithubPrCheck[]): GithubPrCheck[] {
  const rank = (state: GithubPrCheckState) => {
    const index = CHECK_STATES.indexOf(state);
    return index === -1 ? CHECK_STATES.indexOf("unknown") : index;
  };
  return [...checks].sort((a, b) => rank(a.state) - rank(b.state));
}

export function countChecks(
  checks: readonly Pick<GithubPrCheck, "state">[],
): Record<GithubPrCheckState, number> {
  const counts: Record<GithubPrCheckState, number> = {
    pass: 0,
    fail: 0,
    pending: 0,
    skipping: 0,
    cancel: 0,
    unknown: 0,
  };
  for (const check of checks) {
    const state = CHECK_STATES.includes(check.state) ? check.state : "unknown";
    counts[state] += 1;
  }
  return counts;
}

/** One clause per non-zero state, so color never carries the counts alone. */
export function describeCheckCounts(
  counts: Record<GithubPrCheckState, number>,
  tr: Translate = enTranslate,
): string | null {
  const parts = CHECK_STATES.filter((state) => counts[state] > 0).map(
    (state) => tr(CHECK_STATE_KEYS[state].key, { count: counts[state] }),
  );
  return parts.length > 0 ? parts.join(", ") : null;
}

export type GithubPrChecksOverall =
  | { kind: "loading"; description: string }
  | { kind: "error"; description: string }
  | { kind: "fail"; failed: number; description: string }
  | { kind: "pending"; description: string }
  | { kind: "neutral"; description: string }
  | { kind: "pass"; description: string };

/**
 * Overall indicator priority: load error, then fail, pending, cancel/unknown,
 * and success only when a pass exists beside passing/skipping checks. An empty
 * or skipping-only list stays neutral, and initial loading never reads as
 * "no checks".
 */
export function summarizePrChecks(
  input: {
    loading: boolean;
    error: string | null;
    checks: readonly GithubPrCheck[] | null;
  },
  tr: Translate = enTranslate,
): GithubPrChecksOverall {
  if (input.loading) {
    return { kind: "loading", description: tr("checks.summary.loading") };
  }
  if (input.error) {
    const counts = input.checks ? countChecks(input.checks) : null;
    const saved = counts ? describeCheckCounts(counts, tr) : null;
    return {
      kind: "error",
      description: saved
        ? tr("checks.summary.error_saved", { saved })
        : tr("checks.summary.error"),
    };
  }
  const checks = input.checks ?? [];
  const counts = countChecks(checks);
  if (counts.fail > 0) {
    return {
      kind: "fail",
      failed: counts.fail,
      description: describeCheckCounts(counts, tr) ?? tr("inbox.checks.none_reported"),
    };
  }
  if (counts.pending > 0) {
    return {
      kind: "pending",
      description: describeCheckCounts(counts, tr) ?? tr("inbox.checks.none_reported"),
    };
  }
  if (counts.cancel > 0 || counts.unknown > 0) {
    return {
      kind: "neutral",
      description: describeCheckCounts(counts, tr) ?? tr("inbox.checks.none_reported"),
    };
  }
  if (counts.pass > 0) {
    return {
      kind: "pass",
      description: describeCheckCounts(counts, tr) ?? tr("inbox.checks.none_reported"),
    };
  }
  // Empty or skipping-only: neutral, but the skipped count still gets said.
  return {
    kind: "neutral",
    description: describeCheckCounts(counts, tr) ?? tr("inbox.checks.none_reported"),
  };
}

/** Duration only exists when both stamps parse and complete at or after start. */
export function checkDuration(
  startedAt: string | null,
  completedAt: string | null,
): string | null {
  if (!startedAt || !completedAt) return null;
  const start = Date.parse(startedAt);
  const end = Date.parse(completedAt);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) {
    return null;
  }
  const totalSeconds = Math.round((end - start) / 1000);
  if (totalSeconds < 60) return `${totalSeconds}s`;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes < 60) {
    return `${minutes}m ${String(seconds).padStart(2, "0")}s`;
  }
  const hours = Math.floor(minutes / 60);
  return `${hours}h ${String(minutes % 60).padStart(2, "0")}m`;
}

export function isHttpUrl(url: string | null): url is string {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}
