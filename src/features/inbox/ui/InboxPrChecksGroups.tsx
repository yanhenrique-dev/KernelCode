import {
  findCheckRepair,
  type RepairGroup,
} from "./CheckRepairProgress";
import { InboxPrCheckRow } from "./InboxPrCheckRow";
import type { CheckRepair } from "./CheckRepairForm";
import { useLocale } from "../../../shared/lib/locale";
import { ChevronRight } from "../../../shared/ui/icons";
import {
  CHECK_STATES,
  checkStateLabel,
  countChecks,
  describeCheckCounts,
  type GithubPrCheck,
  type GithubPrChecks,
  type GithubPrCheckState,
} from "../model/githubPrChecks";

/** State groups, row keys and the "show passing checks" disclosure. */
export function InboxPrChecksGroups({
  checks,
  rows,
  counts,
  activeFilter,
  showOthers,
  cwd,
  repo,
  repair,
  repairGroups,
  revealScope,
  revealed,
  fixAnchor,
  blocked,
  firstFailure,
  onToggleShowOthers,
  onFixCheck,
}: {
  checks: GithubPrChecks;
  rows: readonly GithubPrCheck[];
  counts: Record<GithubPrCheckState, number>;
  activeFilter: "attention" | "all";
  showOthers: boolean;
  cwd: string;
  repo: string;
  repair?: CheckRepair;
  repairGroups: RepairGroup[];
  revealScope: string;
  revealed: { name: string; workflow: string; scope: string; token: number } | null;
  fixAnchor?: HTMLButtonElement;
  blocked: boolean;
  firstFailure?: GithubPrCheck;
  onToggleShowOthers: () => void;
  onFixCheck: (check: GithubPrCheck, anchor: HTMLButtonElement) => void;
}) {
  const { t } = useLocale();
  const groups = CHECK_STATES.map((state) => ({
    state,
    rows: rows.filter((row) => row.state === state),
    hidden:
      activeFilter === "attention" &&
      !showOthers &&
      (state === "pass" || state === "skipping"),
  }));
  return (
    <>
      {groups.map((group) => {
        // Identical workflow/name/url triples need distinct keys. Count
        // them in one pass per group instead of rescanning each row's
        // predecessors (which was quadratic in the number of checks).
        const occurrences = new Map<string, number>();
        const rowKey = (check: GithubPrCheck) => {
          const identity = JSON.stringify([
            check.workflow,
            check.name,
            check.url,
          ]);
          const index = occurrences.get(identity) ?? 0;
          occurrences.set(identity, index + 1);
          return JSON.stringify([
            cwd,
            repo,
            repair?.number,
            checks.headOid,
            check.workflow,
            check.name,
            check.url,
            index,
          ]);
        };
        return group.rows.length ? (
          <div
            key={group.state}
            hidden={group.hidden}
            className={group.hidden ? "hidden" : ""}
          >
            <h3 className="mb-1.5 mt-3 flex items-center gap-2 px-2 text-[12px] font-normal text-content/55">
              {checkStateLabel(group.state, t)}
              <span className="text-[10px] text-content/35">
                {group.rows.length}
              </span>
            </h3>
            <ul className="flex flex-col gap-0.5">
              {group.rows.map((check) => (
                <InboxPrCheckRow
                  key={rowKey(check)}
                  check={check}
                  wideStatus={repairGroups.length > 0}
                  revealToken={
                    revealed?.scope === revealScope &&
                    revealed.name === check.name &&
                    revealed.workflow === check.workflow
                      ? revealed.token
                      : undefined
                  }
                  repairItem={findCheckRepair(repairGroups, check, checks)}
                  onFix={
                    repair && check.state === "fail"
                      ? (anchor) => onFixCheck(check, anchor)
                      : undefined
                  }
                  fixDisabled={blocked}
                  fixAnchor={fixAnchor}
                  cwd={cwd}
                  repo={repo}
                  headOid={checks.headOid}
                  autoExpand={repairGroups.length === 0 && check === firstFailure}
                  refreshToken={checks}
                />
              ))}
            </ul>
          </div>
        ) : null;
      })}
      {activeFilter === "attention" && counts.pass + counts.skipping > 0 ? (
        <button
          type="button"
          aria-expanded={showOthers}
          onClick={onToggleShowOthers}
          className="mt-3 flex items-center gap-2 border-t border-stroke px-2 pt-4 text-left text-[11px] text-content/50 hover:text-content"
        >
          <ChevronRight
            className={`size-3 ${showOthers ? "rotate-90" : ""}`}
          />
          {describeCheckCounts(
            {
              ...countChecks([]),
              pass: counts.pass,
              skipping: counts.skipping,
            },
            t,
          )}
        </button>
      ) : null}
    </>
  );
}
