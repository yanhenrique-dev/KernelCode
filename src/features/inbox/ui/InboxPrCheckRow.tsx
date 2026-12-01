import {
  CheckRepairStatus,
  type RepairGroup,
} from "./CheckRepairProgress";
import { InboxPrCheckDetails } from "./InboxPrCheckDetails";
import {
  checkMark,
  REFRESH_BUTTON,
} from "./InboxPrChecksStatus";
import { openUrl } from "../../../platform/tauri/opener";
import { useEffect, useId, useRef, useState } from "react";
import { useLocale } from "../../../shared/lib/locale";
import {
  ChevronRight,
  ExternalLink,
  Sparkles,
} from "../../../shared/ui/icons";
import {
  checkDuration,
  checkStateLabel,
  githubActionsJobId,
  isHttpUrl,
  type GithubPrCheck,
} from "../model/githubPrChecks";
import { useGithubCheckDetails } from "./useGithubCheckDetails";

const LINE_BREAK = /\r?\n/;

export function InboxPrCheckRow({
  check,
  cwd,
  repo,
  headOid,
  autoExpand,
  refreshToken,
  onFix,
  fixDisabled,
  fixAnchor,
  repairItem,
  wideStatus,
  revealToken,
}: {
  check: GithubPrCheck;
  cwd: string;
  repo: string;
  headOid: string;
  autoExpand: boolean;
  refreshToken: unknown;
  onFix?: (anchor: HTMLButtonElement) => void;
  fixDisabled?: boolean;
  fixAnchor?: HTMLButtonElement;
  repairItem?: RepairGroup["items"][number];
  wideStatus: boolean;
  revealToken?: number;
}) {
  const rowRef = useRef<HTMLLIElement>(null);
  const fixRef = useRef<HTMLButtonElement>(null);
  const fixOpen = Boolean(fixAnchor && fixAnchor === fixRef.current);
  const jobId = githubActionsJobId(check.url, repo);
  const expandable = Boolean(cwd && jobId);
  const [expanded, setExpanded] = useState(autoExpand && expandable);
  useEffect(() => {
    if (!revealToken) return;
    if (expandable) setExpanded(true);
    const row = rowRef.current;
    if (!row) return;
    row.focus({ preventScroll: true });
    const scroller = row.closest<HTMLElement>("[data-inbox-detail-scroll]");
    if (!scroller) return;
    const bounds = scroller.getBoundingClientRect();
    const scaleY = scroller.offsetHeight
      ? bounds.height / scroller.offsetHeight
      : 1;
    // scrollIntoView also scrolls hidden ancestors, including the desktop shell.
    // Move only the PR viewport, accounting for browser preview zoom.
    scroller.scrollTop +=
      (row.getBoundingClientRect().top - bounds.top) / (scaleY || 1) -
      scroller.clientTop;
  }, [revealToken, expandable]);
  const detailsId = useId();
  const detailsKey = JSON.stringify([
    cwd,
    repo,
    headOid,
    jobId,
    check.state,
    check.startedAt,
    check.completedAt,
  ]);
  useEffect(() => {
    if (autoExpand && expandable) setExpanded(true);
  }, [autoExpand, expandable]);
  const { details, error, loading, retry } = useGithubCheckDetails({
    expanded,
    cwd,
    repo,
    jobId,
    detailsKey,
    refreshToken,
  });
  const { t } = useLocale();
  const mark = checkMark(check.state);
  const status = checkStateLabel(check.state, t);
  const duration = checkDuration(check.startedAt, check.completedAt);
  const workflow = check.workflow.trim();
  const meta = [workflow, status, duration].filter((part) => part).join(" · ");
  const failedStep = details?.steps
    .filter((step) => step.state === "fail")
    .map((step) => step.name)
    .join(", ");
  const failureMessage = details?.annotations
    .find((annotation) => annotation.level === "failure")
    ?.message.split(LINE_BREAK)
    .find((line) => line.trim());
  const subtitle =
    failureMessage || (failedStep ? t("checks.failed_at", { step: failedStep }) : status);
  const title = `${check.name} · ${status}${duration ? t("checks.took", { duration }) : ""}${workflow ? t("checks.workflow_append", { workflow }) : ""}`;
  const url = check.url;
  const linked = isHttpUrl(url);
  const body = (
    <>
      <span className="grid h-7 w-5 shrink-0 place-items-center">
        <mark.Icon className={`size-4 ${mark.className}`} strokeWidth={1.75} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex min-w-0 items-baseline gap-2.5">
          <span
            data-check-name
            title={check.name}
            className="min-w-0 truncate text-[14px] font-medium leading-snug tracking-[-0.15px] text-content @max-[420px]/checks:text-[12px]"
          >
            {check.name}
          </span>
          {workflow ? (
            <span className="min-w-0 shrink-[2] truncate text-[11px] text-content/40 @max-[560px]/checks:hidden">
              {workflow}
            </span>
          ) : null}
        </span>
        {(!repairItem || expanded) && (failureMessage || failedStep) ? (
          <span
            title={subtitle}
            className="mt-0.5 min-w-0 truncate text-[12px] leading-relaxed text-content/55 @max-[420px]/checks:text-[11px]"
          >
            {subtitle}
          </span>
        ) : null}
        <span className="sr-only">
          {meta}
          {failureMessage && failedStep
            ? `; ${t("checks.failed_at", { step: failedStep })}`
            : ""}
        </span>
      </span>
    </>
  );
  const className =
    "flex w-full min-w-0 flex-1 items-center gap-2.5 rounded-md text-left";
  return (
    <li
      ref={rowRef}
      tabIndex={-1}
      className={`min-w-0 rounded-xl outline-none ${expanded ? "bg-content/[0.02]" : ""}`}
    >
      <div className="group/check flex min-w-0 items-center gap-2 rounded-xl px-2 py-2 hover:bg-content/[0.02] @max-[420px]/checks:gap-1">
        {expandable ? (
          <button
            type="button"
            aria-label={t("checks.details_aria", { name: check.name })}
            aria-expanded={expanded}
            aria-controls={detailsId}
            onClick={() => setExpanded(!expanded)}
            className={`${className} min-w-0 flex-1 focus-visible:outline focus-visible:outline-1 focus-visible:outline-content/50`}
          >
            {body}
          </button>
        ) : linked ? (
          // The desktop WebView cannot rely on target=_blank, so rows open
          // through the same opener as every other external link.
          <button
            type="button"
            title={title}
            aria-label={title}
            onClick={() => void openUrl(url)}
            className={className}
          >
            {body}
          </button>
        ) : (
          <div title={title} className={className}>
            {body}
          </div>
        )}
        <span className={`shrink-0 text-left ${wideStatus ? "w-24" : "w-14"}`}>
          {repairItem ? (
            <CheckRepairStatus item={repairItem} />
          ) : (
            <span
              className={`text-[11px] ${mark.className.replace("animate-spin motion-reduce:animate-none", "")}`}
            >
              {status}
            </span>
          )}
        </span>
        <span className="mr-1 w-11 shrink-0 whitespace-nowrap text-right text-[10px] tabular-nums text-content/40 @max-[480px]/checks:hidden">
          {duration}
        </span>
        {onFix ? (
          <button
            type="button"
            ref={fixRef}
            onClick={(event) => onFix(event.currentTarget)}
            disabled={fixDisabled}
            aria-haspopup="dialog"
            aria-expanded={fixOpen}
            aria-label={t("checks.fix_aria", { name: check.name })}
            title={t("checks.fix_title")}
            className="grid size-7 shrink-0 place-items-center rounded-lg bg-content/[0.03] text-content/65 hover:bg-selection hover:text-content focus-visible:outline focus-visible:outline-1 focus-visible:outline-content/50"
          >
            <Sparkles className="size-3.5" strokeWidth={1.75} />
          </button>
        ) : (
          <span className="size-7 shrink-0" aria-hidden="true" />
        )}
        {expandable ? (
          <button
            type="button"
            aria-label={t(
              expanded
                ? "checks.collapse_details_aria"
                : "checks.expand_details_aria",
              { name: check.name },
            )}
            aria-expanded={expanded}
            aria-controls={detailsId}
            onClick={() => setExpanded(!expanded)}
            className="grid size-7 shrink-0 place-items-center rounded-lg text-content/40 hover:bg-content/5 hover:text-content focus-visible:outline focus-visible:outline-1 focus-visible:outline-content/50"
          >
            <ChevronRight
              className={`size-3 transition-transform motion-reduce:transition-none ${expanded ? "rotate-90" : ""}`}
              strokeWidth={1.75}
            />
          </button>
        ) : (
          <span className="size-7 shrink-0" aria-hidden="true" />
        )}
        {linked ? (
          <button
            type="button"
            title={t("checks.view_log_title")}
            aria-label={t("checks.view_log_aria", { name: check.name })}
            onClick={() => void openUrl(url)}
            className={`${REFRESH_BUTTON} opacity-60 group-hover/check:opacity-100 focus-visible:opacity-100`}
          >
            <ExternalLink className="size-3" strokeWidth={1.75} />
          </button>
        ) : (
          <span className="size-6 shrink-0" aria-hidden="true" />
        )}
      </div>
      {expanded ? (
        <InboxPrCheckDetails
          id={detailsId}
          check={check}
          details={details}
          loading={loading}
          error={error}
          cwd={cwd}
          repo={repo}
          headOid={headOid}
          onRetry={retry}
        />
      ) : null}
    </li>
  );
}
