import { useId, useState } from "react";
import { useLocale } from "../../../shared/lib/locale";
import { ChevronRight, MessageSquare } from "../../../shared/ui/icons";
import type { CheckRepair } from "./CheckRepairForm";
import type { GithubPrChecksView } from "../hooks/useGithubPrChecks";
import type {
  RepairGroup,
  RepairItem,
  RepairState,
} from "./CheckRepairProgressModel";
import {
  STATE_PRESENTATIONS,
  SUMMARY_PLURAL,
  StatusIcon,
} from "./CheckRepairProgressStatus";

const PRIORITY: RepairState[] = [
  "repairing",
  "agent-error",
  "fail",
  "stale",
  "refreshing",
  "pending",
  "waiting",
  "interrupted",
  "stopped",
  "cancel",
  "unknown",
  "skipping",
  "pass",
];

export function CheckRepairProgressCard({
  group,
  repair,
  view,
  onShowCheck,
}: {
  group: RepairGroup;
  repair: CheckRepair;
  view: GithubPrChecksView;
  onShowCheck?: (check: RepairItem["check"]) => void;
}) {
  const { t } = useLocale();
  const [expanded, setExpanded] = useState(false);
  const detailsId = useId();
  const counts = new Map<RepairState, number>();
  for (const item of group.items)
    counts.set(item.state, (counts.get(item.state) ?? 0) + 1);
  const lead = PRIORITY.find((state) => counts.has(state)) ?? "waiting";
  const label = t(
    group.items.length === 1 ? "card.check_one" : "card.check_other",
    { count: group.items.length },
  );
  const single = group.items.length === 1 ? group.items[0] : undefined;
  const canShowCheck =
    single?.state === "pass" &&
    onShowCheck &&
    view.checks?.checks.filter(
      (check) =>
        check.name === single.check.name &&
        check.workflow === single.check.workflow,
    ).length === 1;
  return (
    <div className="overflow-hidden rounded-lg border border-stroke bg-content/[0.02]">
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5">
        <button
          type="button"
          aria-label={t("repair.details_aria", { value: label })}
          aria-expanded={expanded}
          aria-controls={detailsId}
          onClick={() => setExpanded(!expanded)}
          className="flex min-w-0 flex-1 items-center gap-2.5 rounded text-left focus-visible:outline focus-visible:outline-1 focus-visible:outline-content/50"
        >
          <StatusIcon state={lead} />
          <span className="min-w-0 flex-1">
            <span
              role="status"
              className="flex flex-wrap gap-x-3 gap-y-0.5 text-[12px] font-medium"
            >
              {[...counts].map(([state, count]) => (
                <span key={state} className={STATE_PRESENTATIONS[state].color}>
                  {[
                    "pass",
                    "fail",
                    "pending",
                    "cancel",
                    "skipping",
                    "unknown",
                  ].includes(state)
                    ? single
                      ? t(STATE_PRESENTATIONS[state].labelKey)
                      : t(
                          count === 1
                            ? "repair.count_summary_one"
                            : "repair.count_summary_other",
                          {
                            count,
                            summary:
                              count === 1
                                ? t(STATE_PRESENTATIONS[state].summaryKey)
                                : t(
                                    SUMMARY_PLURAL[state] ??
                                      STATE_PRESENTATIONS[state].summaryKey,
                                  ),
                          },
                        )
                    : counts.size === 1
                      ? t(STATE_PRESENTATIONS[state].summaryKey)
                      : `${count} ${t(STATE_PRESENTATIONS[state].labelKey).toLowerCase()}`}
                </span>
              ))}
            </span>
            <span
              title={
                single
                  ? `${single.check.workflow}: ${single.check.name}`
                  : undefined
              }
              className="mt-0.5 block truncate text-[11px] text-content/65"
            >
              {single
                ? single.check.name
                : t("repair.ci_for", { value: label })}
            </span>
          </span>
          <ChevronRight
            aria-hidden="true"
            className={`size-3 shrink-0 text-content/40 transition-transform motion-reduce:transition-none ${expanded ? "rotate-90" : ""}`}
          />
        </button>
        {canShowCheck ? (
          <button
            type="button"
            onClick={() => onShowCheck?.(single.check)}
            className="shrink-0 rounded-md px-2 py-1.5 text-[11px] text-content/70 hover:bg-selection hover:text-content focus-visible:outline focus-visible:outline-1 focus-visible:outline-content/50"
          >
            {t("repair.show_check")}
          </button>
        ) : null}
        {repair.onOpenSession ? (
          <button
            type="button"
            onClick={() => void repair.onOpenSession?.(group.sessionId)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-stroke px-2.5 py-1.5 text-[11px] text-content/70 hover:bg-selection hover:text-content focus-visible:outline focus-visible:outline-1 focus-visible:outline-content/50"
          >
            <MessageSquare aria-hidden="true" className="size-3.5" />
            {t("repair.open_conversation")}
          </button>
        ) : null}
      </div>
      {expanded ? (
        <div
          id={detailsId}
          className="space-y-2 border-t border-stroke px-3 py-2.5 text-[11px] text-content/55"
        >
          <p>{t("repair.included_checks")}</p>
          <ul className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto">
            {group.items.map(({ check }) => (
              <li
                key={JSON.stringify([check.workflow, check.name, check.url])}
                title={check.workflow}
                className="max-w-full truncate rounded bg-content/5 px-2 py-1 text-content/75"
              >
                {check.name}
              </li>
            ))}
          </ul>
          <p>
            {t("repair.latest_commit")}{" "}
            <span className="font-mono">
              {view.checks?.headOid.slice(0, 7) || t("repair.unavailable")}
            </span>
            . {t("repair.results_hint")}
          </p>
        </div>
      ) : null}
    </div>
  );
}
