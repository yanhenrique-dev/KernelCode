import { type RefObject } from "react";
import { useLocale } from "../../../shared/lib/locale";
import {
  LoaderCircle,
  RefreshCw,
  Sparkles,
} from "../../../shared/ui/icons";
import {
  describeCheckCounts,
  type GithubPrCheck,
  type GithubPrCheckState,
} from "../model/githubPrChecks";
import type { CheckRepair } from "./CheckRepairForm";
import { REFRESH_BUTTON } from "./InboxPrChecksStatus";

/** Rollup title, "fix all" action and manual refresh. */
export function InboxPrChecksHeader({
  rows,
  counts,
  attention,
  repair,
  refreshing,
  blocked,
  allFixRef,
  fixOpen,
  onFixAll,
  onRefresh,
}: {
  rows: readonly GithubPrCheck[];
  counts: Record<GithubPrCheckState, number>;
  attention: number;
  repair?: CheckRepair;
  refreshing: boolean;
  blocked: boolean;
  allFixRef: RefObject<HTMLButtonElement | null>;
  fixOpen: boolean;
  onFixAll: (anchor: HTMLButtonElement) => void;
  onRefresh: () => void;
}) {
  const { t } = useLocale();
  const headline = counts.fail
    ? t(counts.fail === 1 ? "checks.headline.fix_one" : "checks.headline.fix_other", { count: counts.fail })
    : counts.pending
      ? t(counts.pending === 1 ? "checks.headline.running_one" : "checks.headline.running_other", { count: counts.pending })
      : attention
        ? t(attention === 1 ? "checks.headline.attention_one" : "checks.headline.attention_other", { count: attention })
        : counts.pass
          ? t("checks.headline.passed")
          : t("checks.headline.none");
  const summary = describeCheckCounts({ ...counts, fail: 0 }, t);
  return (
    <div className="mb-3 flex min-w-0 flex-wrap items-start justify-between gap-3 px-2">
      <div className="min-w-0">
        {rows.length ? (
          <>
            <h2 className="text-[18px] font-medium leading-snug tracking-[-0.35px] @max-[420px]/checks:text-[16px]">
              {headline}
            </h2>
            {summary ? (
              <p className="mt-1 text-[12px] text-content/55">
                {summary.charAt(0).toUpperCase() + summary.slice(1)}.
              </p>
            ) : null}
            <span className="sr-only">
              {describeCheckCounts(counts, t)}
            </span>
          </>
        ) : null}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {repair && rows.some((row) => row.state === "fail") ? (
          <button
            ref={allFixRef}
            type="button"
            disabled={blocked}
            onClick={(event) => onFixAll(event.currentTarget)}
            aria-haspopup="dialog"
            aria-label={t("checks.fix_all")}
            aria-expanded={fixOpen}
            className="primary-action inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-medium focus-visible:outline focus-visible:outline-1 focus-visible:outline-content/50"
          >
            <Sparkles className="size-3.5" strokeWidth={1.75} />
            {t("checks.fix_all")}
            <span
              aria-hidden="true"
              className="ml-1 border-l border-current/20 pl-2 text-[10px] opacity-55"
            >
              {counts.fail}
            </span>
          </button>
        ) : null}
        <button
          type="button"
          title={t("checks.refresh")}
          aria-label={t("checks.refresh")}
          disabled={refreshing}
          onClick={onRefresh}
          className={REFRESH_BUTTON}
        >
          {refreshing ? (
            <LoaderCircle
              className="size-3.5 animate-spin motion-reduce:animate-none"
              strokeWidth={1.75}
            />
          ) : (
            <RefreshCw className="size-3.5" strokeWidth={1.75} />
          )}
        </button>
      </div>
    </div>
  );
}

/** Attention/all segmented filter plus the failures-first hint. */
export function InboxPrChecksFilter({
  activeFilter,
  attention,
  total,
  failCount,
  onSelect,
}: {
  activeFilter: "attention" | "all";
  attention: number;
  total: number;
  failCount: number;
  onSelect: (value: "attention" | "all") => void;
}) {
  const { t } = useLocale();
  return (
    <div className="flex items-center justify-between gap-3 py-2">
      <div
        role="group"
        className="inline-flex gap-0.5 rounded-lg border border-stroke bg-content/[0.02] p-0.5"
        aria-label={t("checks.filter_aria")}
      >
        {(
          [
            ["attention", t("checks.filter.attention"), attention],
            ["all", t("checks.filter.all"), total],
          ] as const
        ).map(([value, label, count]) => (
          <button
            key={value}
            type="button"
            aria-label={`${label}: ${count}`}
            aria-pressed={activeFilter === value}
            disabled={value === "attention" && !attention}
            onClick={() => onSelect(value)}
            className={`inline-flex items-center gap-2 rounded-md px-2.5 py-1 text-[12px] disabled:opacity-40 ${activeFilter === value ? "bg-selection text-content shadow-sm" : "text-content/50 hover:text-content"}`}
          >
            {label}
            <span className="tabular-nums text-content/40">{count}</span>
          </button>
        ))}
      </div>
      <span className="text-[10px] text-content/40 @max-[420px]/checks:hidden">
        {failCount ? t("checks.failures_first") : ""}
      </span>
    </div>
  );
}
