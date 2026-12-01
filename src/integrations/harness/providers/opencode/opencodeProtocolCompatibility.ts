import type { RuntimeMode } from "../../../../features/sessions/model/session";
import { loadLocale, t as translate } from "../../../../shared/lib/locale";
import {
  asRecord,
  LAST_TESTED_OPENCODE_VERSION,
  MINIMUM_OPENCODE_VERSION,
  stringField,
  type OpenCodePermissionRule,
  type OpenCodeSessionErrorKind,
  type OpenCodeV2PermissionRule,
  type OpenCodeVersionErrorReason,
} from "./opencodeProtocolCore";

const tr = (
  key: Parameters<typeof translate>[1],
  vars?: Record<string, string | number>,
) => translate(loadLocale(), key, vars);

const SEMVER_PATTERN =
  /(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?/;

export function parseOpenCodeVersion(output: string): string | null {
  const match = output.match(SEMVER_PATTERN);
  if (!match) return null;
  const [, major, minor, patch, prerelease] = match;
  return `${major}.${minor}.${patch}${prerelease ? `-${prerelease}` : ""}`;
}

export type SemverParts = {
  numbers: [number, number, number];
  prerelease: string[];
};

/**
 * Semver split for precedence. Build metadata is parsed and dropped, as
 * semver.org §10 requires it to carry no ordering.
 */
export function parseSemver(value: string): SemverParts | null {
  const match = value.trim().match(SEMVER_PATTERN);
  if (!match) return null;
  const [, major, minor, patch, prerelease] = match;
  return {
    numbers: [
      Number.parseInt(major, 10),
      Number.parseInt(minor, 10),
      Number.parseInt(patch, 10),
    ],
    prerelease: prerelease ? prerelease.split(".") : [],
  };
}

/**
 * Semver precedence. A prerelease sorts below its release (`2.1.0-next.5 <
 * 2.1.0`), numeric identifiers compare numerically, and a numeric identifier
 * sorts below an alphanumeric one.
 */
export function compareSemver(left: string, right: string): number {
  const a = parseSemver(left);
  const b = parseSemver(right);
  if (!a || !b) return 0;
  for (let i = 0; i < 3; i += 1) {
    const delta = a.numbers[i] - b.numbers[i];
    if (delta !== 0) return delta;
  }
  if (a.prerelease.length === 0 && b.prerelease.length === 0) return 0;
  if (a.prerelease.length === 0) return 1;
  if (b.prerelease.length === 0) return -1;
  const shared = Math.min(a.prerelease.length, b.prerelease.length);
  for (let i = 0; i < shared; i += 1) {
    const delta = compareIdentifier(a.prerelease[i], b.prerelease[i]);
    if (delta !== 0) return delta;
  }
  return a.prerelease.length - b.prerelease.length;
}

function compareIdentifier(left: string, right: string): number {
  const leftNumeric = /^\d+$/.test(left);
  const rightNumeric = /^\d+$/.test(right);
  if (leftNumeric && rightNumeric) {
    return Number.parseInt(left, 10) - Number.parseInt(right, 10);
  }
  if (leftNumeric) return -1;
  if (rightNumeric) return 1;
  return left < right ? -1 : left > right ? 1 : 0;
}

/**
 * True when the release is newer than the newest one this build was written
 * against. Callers warn; they do not block, because a minor bump should not
 * take a working install offline.
 */
export function isNewerThanTestedOpenCode(version: string | null): boolean {
  if (!version) return false;
  return compareSemver(version, LAST_TESTED_OPENCODE_VERSION) > 0;
}

export class OpenCodeVersionError extends Error {
  readonly reason: OpenCodeVersionErrorReason;

  constructor(reason: OpenCodeVersionErrorReason, message: string) {
    super(message);
    this.name = "OpenCodeVersionError";
    this.reason = reason;
  }
}

export function assertSupportedOpenCodeVersion(version: string | null): void {
  const parsed = version ? parseSemver(version) : null;
  if (!version || !parsed) {
    throw new OpenCodeVersionError(
      "unreadable",
      tr("harness.opencode.version_unreadable", {
        minimum: MINIMUM_OPENCODE_VERSION,
      }),
    );
  }
  if (compareSemver(version, MINIMUM_OPENCODE_VERSION) < 0) {
    throw new OpenCodeVersionError(
      "too-old",
      tr("harness.opencode.version_too_old", {
        version,
        minimum: MINIMUM_OPENCODE_VERSION,
      }),
    );
  }
}

export function buildOpenCodePermissionRules(
  runtimeMode: RuntimeMode,
): OpenCodePermissionRule[] {
  if (runtimeMode === "full-access") {
    return [{ permission: "*", pattern: "*", action: "allow" }];
  }
  // Supervised asks for every tool except questions, the same prompt the
  // approval UI already renders for commands and edits.
  return [
    { permission: "*", pattern: "*", action: "ask" },
    { permission: "question", pattern: "*", action: "allow" },
  ];
}

export function toOpenCodeV2PermissionRules(
  rules: OpenCodePermissionRule[],
): OpenCodeV2PermissionRule[] {
  return rules.map((rule) => ({
    action: rule.permission,
    resource: rule.pattern,
    effect: rule.action,
  }));
}

export function toOpenCodePermissionReply(
  decision: "allow" | "always" | "deny",
): "once" | "always" | "reject" {
  if (decision === "always") return "always";
  return decision === "allow" ? "once" : "reject";
}

export function permissionTitle(
  permission: string,
  patterns: string[],
): string {
  const detail = patterns.length > 0 ? patterns.join("\n") : permission;
  switch (permission) {
    case "bash":
      return detail ? `Run ${detail}` : "Run command";
    case "edit":
      return detail ? `Edit ${detail}` : "Edit file";
    case "read":
      return detail ? `Read ${detail}` : "Read file";
    default:
      return detail || permission;
  }
}

export function sessionErrorMessage(error: unknown): string {
  if (!error || typeof error !== "object") return "OpenCode session failed.";
  const rec = error as Record<string, unknown>;
  const data = asRecord(rec.data);
  const message =
    stringField(data, "message") ??
    stringField(rec, "message") ??
    stringField(asRecord(rec.error), "message");
  return message ?? "OpenCode session failed.";
}

/**
 * Classifies a v2 terminal error. `provider.internal` is only a provider
 * outage when the upstream status says so; a 500 can still be a request the
 * server rejected, so it keeps the raw message.
 */
export function openCodeSessionErrorKind(
  error: unknown,
): OpenCodeSessionErrorKind {
  const rec = asRecord(error);
  const type = stringField(rec, "type");
  if (type === "aborted") return "aborted";
  if (type === "provider.no-route") return "model-unavailable";
  const rawStatus = rec?.status;
  const status =
    typeof rawStatus === "number"
      ? rawStatus
      : typeof rawStatus === "string"
        ? Number.parseInt(rawStatus, 10)
        : Number.NaN;
  if (
    type === "provider.internal" &&
    (status === 502 || status === 503 || status === 504)
  ) {
    return "provider-unavailable";
  }
  return "other";
}

/**
 * Text for a v2 terminal error. An aborted run is the user's own stop, so it
 * returns undefined and the caller closes the turn without an error block.
 */
export function openCodeSessionErrorNotice(
  error: unknown,
): string | undefined {
  switch (openCodeSessionErrorKind(error)) {
    case "aborted":
      return undefined;
    case "provider-unavailable":
      return tr("session.error.provider_unavailable");
    case "model-unavailable":
      return tr("session.error.provider_no_route");
    default:
      return sessionErrorMessage(error);
  }
}
