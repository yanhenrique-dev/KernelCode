import { CheckRepairForm, type CheckRepair } from "./CheckRepairForm";
import { CheckRepairProgress, useCheckRepairs } from "./CheckRepairProgress";
import { InboxPrChecksGroups } from "./InboxPrChecksGroups";
import {
  InboxPrChecksFilter,
  InboxPrChecksHeader,
} from "./InboxPrChecksHeader";
import {
  InboxPrChecksEmpty,
  InboxPrChecksLoadError,
  InboxPrChecksLoading,
  InboxPrChecksStaleNotice,
} from "./InboxPrChecksStates";
import { useEffect, useRef, useState } from "react";
import { useLocale } from "../../../shared/lib/locale";
import type { GithubPrChecksView } from "../hooks/useGithubPrChecks";
import {
  countChecks,
  sortChecks,
  type GithubPrCheck,
} from "../model/githubPrChecks";

export { PrChecksTab } from "./InboxPrChecksStatus";

function selectedChecksStillFailed(
  selected: readonly GithubPrCheck[],
  current: readonly GithubPrCheck[],
): boolean {
  const failures = new Map<string, number>();
  const identity = (check: GithubPrCheck) =>
    JSON.stringify([check.workflow, check.name, check.url]);
  for (const check of current) {
    if (check.state !== "fail") continue;
    const key = identity(check);
    failures.set(key, (failures.get(key) ?? 0) + 1);
  }
  return selected.every((check) => {
    const key = identity(check);
    const count = failures.get(key) ?? 0;
    if (count === 0) return false;
    failures.set(key, count - 1);
    return true;
  });
}

/**
 * Checks tab body: manual refresh, initial loading, the no-checks state and a
 * load error with retry. A failed refresh keeps the previous rows on screen
 * behind an explicit out-of-date notice.
 */
export function InboxPrChecks({
  view,
  onRefresh,
  cwd = "",
  repo = "",
  repair,
}: {
  view: GithubPrChecksView;
  onRefresh: () => void;
  cwd?: string;
  repo?: string;
  repair?: CheckRepair;
}) {
  const { t } = useLocale();
  const { checks, loading, refreshing, error, stale } = view;
  const repairGroups = useCheckRepairs(cwd, repo, repair?.number, view);
  const revealScope = JSON.stringify([
    cwd,
    repo,
    repair?.number,
    checks?.headOid,
  ]);
  const [revealed, setRevealed] = useState<{
    name: string;
    workflow: string;
    scope: string;
    token: number;
  } | null>(null);
  const [filter, setFilter] = useState<"attention" | "all">("attention");
  const [showOthers, setShowOthers] = useState(false);
  const allFixRef = useRef<HTMLButtonElement>(null);
  const [selection, setSelection] = useState<{
    checks: GithubPrCheck[];
    anchor: HTMLButtonElement;
    scope: string;
  } | null>(null);
  const selectionValid = Boolean(
    selection &&
      checks &&
      selection.scope === revealScope &&
      selectedChecksStillFailed(selection.checks, checks.checks),
  );
  useEffect(() => {
    if (selection && !selectionValid) setSelection(null);
  }, [selection, selectionValid]);
  if (loading) {
    return <InboxPrChecksLoading />;
  }
  if (!checks && error) {
    return <InboxPrChecksLoadError error={error} onRefresh={onRefresh} />;
  }
  const rows = checks ? sortChecks(checks.checks) : [];
  const counts = countChecks(rows);
  const attention =
    counts.fail + counts.pending + counts.cancel + counts.unknown;
  const activeFilter = attention ? filter : "all";
  const firstFailure = rows.find((row) => row.state === "fail");
  const blocked = refreshing || stale || Boolean(error);
  return (
    <section
      data-inbox-pr-checks
      aria-label={t("checks.section_aria")}
      className="@container/checks flex min-w-0 flex-col gap-2"
    >
      <InboxPrChecksHeader
        rows={rows}
        counts={counts}
        attention={attention}
        repair={repair}
        refreshing={refreshing}
        blocked={blocked}
        allFixRef={allFixRef}
        fixOpen={Boolean(selection && selection.anchor === allFixRef.current)}
        onFixAll={(anchor) =>
          setSelection({
            checks: rows.filter((row) => row.state === "fail"),
            anchor,
            scope: revealScope,
          })
        }
        onRefresh={onRefresh}
      />
      {repair ? (
        <CheckRepairProgress
          cwd={cwd}
          repo={repo}
          repair={repair}
          view={view}
          onShowCheck={(check) => {
            setFilter("all");
            setSelection(null);
            setRevealed((previous) => ({
              name: check.name,
              workflow: check.workflow,
              scope: revealScope,
              token: (previous?.token ?? 0) + 1,
            }));
          }}
        />
      ) : null}
      {stale && error ? <InboxPrChecksStaleNotice /> : null}
      {selection && selectionValid && repair ? (
        <CheckRepairForm
          key={`${selection.scope}:${JSON.stringify(selection.checks)}`}
          anchor={selection.anchor}
          checks={selection.checks}
          headOid={checks?.headOid ?? ""}
          cwd={cwd}
          repo={repo}
          repair={repair}
          blocked={blocked}
          onClose={() => setSelection(null)}
        />
      ) : null}
      {rows.length > 0 ? (
        <InboxPrChecksFilter
          activeFilter={activeFilter}
          attention={attention}
          total={rows.length}
          failCount={counts.fail}
          onSelect={(value) => {
            setFilter(value);
            setShowOthers(false);
            setSelection(null);
          }}
        />
      ) : null}
      {rows.length === 0 ? (
        <InboxPrChecksEmpty />
      ) : checks ? (
        <InboxPrChecksGroups
          checks={checks}
          rows={rows}
          counts={counts}
          activeFilter={activeFilter}
          showOthers={showOthers}
          cwd={cwd}
          repo={repo}
          repair={repair}
          repairGroups={repairGroups}
          revealScope={revealScope}
          revealed={revealed}
          fixAnchor={selection?.anchor}
          blocked={blocked}
          firstFailure={firstFailure}
          onToggleShowOthers={() => setShowOthers(!showOthers)}
          onFixCheck={(check, anchor) =>
            setSelection({
              checks: [check],
              anchor,
              scope: revealScope,
            })
          }
        />
      ) : null}
    </section>
  );
}
