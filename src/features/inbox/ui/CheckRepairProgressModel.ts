import { useSyncExternalStore } from "react";
import { sameProjectPath } from "../../projects/model/recents";
import {
  getCiRepairs,
  subscribeCiRepairs,
  type TrackedCiRepair,
} from "../model/ciRepairTracking";
import {
  githubActionsJobId,
  type GithubPrCheck,
  type GithubPrChecks,
  type GithubPrCheckState,
} from "../model/githubPrChecks";
import type { GithubPrChecksView } from "../hooks/useGithubPrChecks";

export type RepairState =
  | GithubPrCheckState
  | "repairing"
  | "waiting"
  | "stale"
  | "refreshing"
  | "stopped"
  | "interrupted"
  | "agent-error";
export type RepairItem = {
  attempt: TrackedCiRepair;
  check: TrackedCiRepair["checks"][number];
  state: RepairState;
};
export type RepairGroup = { sessionId: string; items: RepairItem[] };

function repairKey(check: { name: string; workflow: string }): string {
  return JSON.stringify([check.workflow, check.name]);
}

// The checks view asks about every row on every poll. Index the two immutable
// inputs once per render instead of flattening both collections per row.
const candidatesByGroups = new WeakMap<
  RepairGroup[],
  Map<string, RepairItem[]>
>();
function candidatesFor(groups: RepairGroup[]): Map<string, RepairItem[]> {
  let byKey = candidatesByGroups.get(groups);
  if (!byKey) {
    byKey = new Map<string, RepairItem[]>();
    for (const group of groups) {
      for (const item of group.items) {
        const key = repairKey(item.check);
        const list = byKey.get(key);
        if (list) list.push(item);
        else byKey.set(key, [item]);
      }
    }
    candidatesByGroups.set(groups, byKey);
  }
  return byKey;
}

const countsByChecks = new WeakMap<GithubPrChecks, Map<string, number>>();
function countsFor(current: GithubPrChecks): Map<string, number> {
  let counts = countsByChecks.get(current);
  if (!counts) {
    counts = new Map<string, number>();
    for (const item of current.checks) {
      const key = repairKey(item);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    countsByChecks.set(current, counts);
  }
  return counts;
}

export function findCheckRepair(
  groups: RepairGroup[],
  check: GithubPrCheck,
  current: GithubPrChecks,
): RepairItem | undefined {
  const candidates = candidatesFor(groups).get(repairKey(check)) ?? [];
  const exact = candidates.find(
    (item) =>
      item.attempt.headOid === current.headOid && item.check.url === check.url,
  );
  if (exact) return exact;
  // A new commit changes job URLs. Match by name only when both sides are unique.
  if (
    candidates.length !== 1 ||
    candidates[0].attempt.headOid === current.headOid
  )
    return undefined;
  return (countsFor(current).get(repairKey(check)) ?? 0) === 1
    ? candidates[0]
    : undefined;
}

function repairState(
  attempt: TrackedCiRepair,
  check: RepairItem["check"],
  view: GithubPrChecksView,
  ambiguous: boolean,
): RepairState {
  if (attempt.phase === "running") return "repairing";
  if (attempt.phase === "failed") return "agent-error";
  if (attempt.phase === "cancelled") return "stopped";
  if (attempt.phase === "interrupted") return "interrupted";
  if (view.stale || view.error) return "stale";
  if (view.loading || view.refreshing) return "refreshing";
  const current = view.checks;
  if (!current || current.headOid === attempt.headOid || ambiguous)
    return "waiting";
  const matches = current.checks.filter(
    (item) => item.name === check.name && item.workflow === check.workflow,
  );
  const originals = attempt.checks.filter(
    (item) => item.name === check.name && item.workflow === check.workflow,
  );
  if (matches.length !== 1 || originals.length !== 1) return "waiting";
  const latest = matches[0];
  // Only a distinct, newer job can verify a completed repair attempt.
  if (
    (githubActionsJobId(check.url, attempt.repo) && latest.url === check.url) ||
    !latest.startedAt ||
    !Number.isFinite(Date.parse(latest.startedAt)) ||
    Date.parse(latest.startedAt) < attempt.startedAt
  )
    return "waiting";
  return latest.state;
}

export function useCheckRepairs(
  cwd: string,
  repo: string,
  number: number | undefined,
  view: GithubPrChecksView,
): RepairGroup[] {
  const attempts = useSyncExternalStore(
    subscribeCiRepairs,
    getCiRepairs,
    getCiRepairs,
  );
  const seen = new Map<string, { headOid: string; urls: Set<string | null> }>();
  const groups = new Map<string, RepairGroup>();
  const counts = new Map<string, number>();
  for (const attempt of attempts) {
    if (
      !sameProjectPath(attempt.cwd, cwd) ||
      attempt.repo.toLowerCase() !== repo.toLowerCase() ||
      attempt.number !== number
    )
      continue;
    for (const check of attempt.checks) {
      const key = JSON.stringify([check.workflow, check.name]);
      const previous = seen.get(key);
      if (
        previous &&
        (previous.headOid !== attempt.headOid || previous.urls.has(check.url))
      )
        continue;
      if (previous) previous.urls.add(check.url);
      else
        seen.set(key, { headOid: attempt.headOid, urls: new Set([check.url]) });
      const group = groups.get(attempt.sessionId) ?? {
        sessionId: attempt.sessionId,
        items: [],
      };
      group.items.push({
        attempt,
        check,
        state: "waiting",
      });
      counts.set(key, (counts.get(key) ?? 0) + 1);
      groups.set(attempt.sessionId, group);
    }
  }
  for (const group of groups.values()) {
    for (const item of group.items) {
      const key = JSON.stringify([item.check.workflow, item.check.name]);
      item.state = repairState(
        item.attempt,
        item.check,
        view,
        (counts.get(key) ?? 0) > 1,
      );
    }
  }
  return [...groups.values()];
}
