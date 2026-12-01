import { useLocale } from "../../../shared/lib/locale";
import { CheckRepairProgressCard } from "./CheckRepairProgressCard";
import { useCheckRepairs, type RepairItem } from "./CheckRepairProgressModel";
import type { CheckRepair } from "./CheckRepairForm";
import type { GithubPrChecksView } from "../hooks/useGithubPrChecks";

export { CheckRepairStatus } from "./CheckRepairProgressStatus";
export { findCheckRepair, useCheckRepairs } from "./CheckRepairProgressModel";
export type { RepairGroup } from "./CheckRepairProgressModel";

export function CheckRepairProgress({
  cwd,
  repo,
  repair,
  view,
  onShowCheck,
}: {
  cwd: string;
  repo: string;
  repair: CheckRepair;
  view: GithubPrChecksView;
  onShowCheck?: (check: RepairItem["check"]) => void;
}) {
  const { t } = useLocale();
  const groups = useCheckRepairs(cwd, repo, repair.number, view);
  if (!groups.length) return null;
  return (
    <div
      role="group"
      className="space-y-2"
      aria-label={t("repair.progress_aria")}
    >
      {groups.map((group) => (
        <CheckRepairProgressCard
          key={group.sessionId}
          group={group}
          repair={repair}
          view={view}
          onShowCheck={onShowCheck}
        />
      ))}
    </div>
  );
}
