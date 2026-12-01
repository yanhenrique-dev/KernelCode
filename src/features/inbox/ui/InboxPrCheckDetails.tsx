import { CheckEvidence } from "./CheckEvidence";
import { useLocale } from "../../../shared/lib/locale";
import {
  ChevronRight,
  LoaderCircle,
} from "../../../shared/ui/icons";
import {
  checkDuration,
  checkStateLabel,
  countChecks,
  describeCheckCounts,
  type GithubCheckDetails,
  type GithubPrCheck,
} from "../model/githubPrChecks";
import { checkMark } from "./InboxPrChecksStatus";

/** Expanded job evidence: loading/error states, annotations and steps. */
export function InboxPrCheckDetails({
  id,
  check,
  details,
  loading,
  error,
  cwd,
  repo,
  headOid,
  onRetry,
}: {
  id: string;
  check: GithubPrCheck;
  details: GithubCheckDetails | null;
  loading: boolean;
  error: string | null;
  cwd: string;
  repo: string;
  headOid: string;
  onRetry: () => void;
}) {
  const { t } = useLocale();
  return (
    <div
      id={id}
      className="min-w-0 space-y-3 py-3 pl-10 pr-3 text-[12px] @max-[420px]/checks:pl-3"
    >
      {loading && !details ? (
        <p
          role="status"
          className="flex items-center gap-2 px-2 py-1 text-content/50"
        >
          <LoaderCircle
            className="size-4 shrink-0 animate-spin motion-reduce:animate-none"
            strokeWidth={1.75}
          />
          {t("checks.steps_loading")}
        </p>
      ) : null}
      {error ? (
        <div role="alert" className="space-y-2 text-content/60">
          <p>{t("checks.job_error")}</p>
          <p className="break-words text-[11px]">{error}</p>
          <button
            type="button"
            onClick={onRetry}
            className="rounded px-2 py-1 hover:bg-content/5"
          >
            {t("checks.job_retry")}
          </button>
        </div>
      ) : null}
      {details ? (
        <>
          {details.annotations.length ? (
            <CheckEvidence
              annotations={details.annotations}
              cwd={cwd}
              repo={repo}
              headOid={headOid}
            />
          ) : null}
          {details.steps.length ? (
            <details className="group/steps">
              <summary className="flex cursor-pointer list-none items-center gap-1 text-[11px] text-content/50 hover:text-content [&::-webkit-details-marker]:hidden">
                <ChevronRight className="size-3 transition-transform group-open/steps:rotate-90 motion-reduce:transition-none" />
                {t("checks.view_steps")}
                <span className="ml-auto pl-2 text-right text-[10px] text-content/35 @max-[420px]/checks:hidden">
                  {describeCheckCounts(
                    countChecks(details.steps),
                    t,
                  )}
                </span>
              </summary>
              <ol
                className="space-y-1"
                aria-label={t("checks.steps_aria", { name: check.name })}
              >
                {details.steps.map((step, index) => {
                  const stepMark = checkMark(step.state);
                  return (
                    <li
                      key={index}
                      className={`flex items-center gap-2 rounded px-2 py-1 ${step.state === "fail" ? "bg-rose-400/5" : ""}`}
                    >
                      <stepMark.Icon
                        className={`size-4 shrink-0 ${stepMark.className}`}
                        strokeWidth={1.75}
                      />
                      <span className="min-w-0 flex-1 break-words text-content/80">
                        {step.name}
                        <span className="sr-only">
                          : {checkStateLabel(step.state, t)}
                        </span>
                      </span>
                      <span className="shrink-0 tabular-nums text-content/45">
                        {checkDuration(step.startedAt, step.completedAt)}
                      </span>
                    </li>
                  );
                })}
              </ol>
            </details>
          ) : (
            <p className="text-content/50">
              {t("checks.no_steps")}
            </p>
          )}
          {check.state === "fail" &&
          !details.annotations.length &&
          !details.notice ? (
            <p className="mt-3 text-content/50">
              {t("checks.no_annotations")}
            </p>
          ) : null}
          {details.notice ? (
            <p role="status" className="mt-3 text-content/50">
              {details.notice}
            </p>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
