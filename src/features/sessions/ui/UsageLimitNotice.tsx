import { useEffect, useState, type ReactNode } from "react";
import { Clock, Gauge, Play, X } from "../../../shared/ui/icons";
import type { UsageLimit } from "../model/session";
import { formatUsageLimitReset } from "../model/usageLimit";
import { useLocale } from "../../../shared/lib/locale";

const BUTTON =
  "flex h-6 shrink-0 items-center gap-1.5 rounded-md px-1.5 hover:bg-content/10 hover:text-content";

export function UsageLimitNotice({
  limit,
  onResume,
  onResumeAtReset,
  onDismiss,
  variant = "composer",
  providerName,
  modelPicker,
}: {
  limit: UsageLimit;
  onResume?: () => void;
  onResumeAtReset?: (enabled: boolean) => void;
  onDismiss?: () => void;
  variant?: "composer" | "mono";
  providerName?: string;
  modelPicker?: ReactNode;
}) {
  const { t } = useLocale();
  const [now, setNow] = useState(Date.now);
  const waiting = limit.resetsAt != null && limit.resetsAt > now;
  // Tick the countdown, and flip to "Resume" once the window resets.
  useEffect(() => {
    if (!waiting) return;
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, [waiting]);

  return (
    <div
      className={
        variant === "mono"
          ? "mx-1.5 mb-2 rounded-lg border border-amber-400/20 bg-amber-400/6 px-3 py-2.5 text-[12px] text-content/60"
          : "px-2 text-content/55"
      }
      data-usage-limit
      role="status"
    >
      <div
        className={
          variant === "mono"
            ? "flex items-center gap-2"
            : "relative z-0 flex h-8 items-center gap-2 rounded-t-[10px] border border-b-0 border-amber-400/25 bg-amber-400/10 px-2 text-[12px]"
        }
      >
        <Gauge aria-hidden className="size-3.5 shrink-0 text-amber-400" />
        <span className="shrink-0 text-content/85">
          {providerName
            ? t("notice.usage.limit_provider", { provider: providerName })
            : t("notice.usage.limit")}
        </span>
        {variant === "mono" ? null : (
          <span className="min-w-0 flex-1 truncate">
            {limit.resetsAt == null
              ? ""
              : waiting
                ? t("notice.usage.resets", {
                    time: formatUsageLimitReset(limit.resetsAt, now),
                  })
                : t("notice.usage.reset_done")}
          </span>
        )}
        {variant === "mono" ? null : modelPicker}
        {variant === "mono" ? null : (
          <ResumeControls
            limit={limit}
            waiting={waiting}
            onResume={onResume}
            onResumeAtReset={onResumeAtReset}
          />
        )}
        {onDismiss ? (
          <button
            type="button"
            title={t("notice.dismiss")}
            aria-label={t("notice.usage.dismiss_aria")}
            onClick={onDismiss}
            className="ml-auto grid size-6 shrink-0 place-items-center rounded-md hover:bg-content/10 hover:text-content"
          >
            <X aria-hidden className="size-3.5" />
          </button>
        ) : null}
      </div>
      {variant === "mono" ? (
        <div className="pl-5.5">
          <p className="mt-1 leading-relaxed">
            {t("notice.usage.saved_hint")}
          </p>
          {limit.resetsAt != null ? (
            <p className="mt-1 text-content/45">
              {waiting
                ? t("notice.usage.resets", {
                    time: formatUsageLimitReset(limit.resetsAt, now),
                  })
                : t("notice.usage.reset_done")}
            </p>
          ) : null}
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
            {modelPicker}
            <ResumeControls
              limit={limit}
              waiting={waiting}
              onResume={onResume}
              onResumeAtReset={onResumeAtReset}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}

function ResumeControls({
  limit,
  waiting,
  onResume,
  onResumeAtReset,
}: {
  limit: UsageLimit;
  waiting: boolean;
  onResume?: () => void;
  onResumeAtReset?: (enabled: boolean) => void;
}) {
  const { t } = useLocale();
  return (
    <>
      {!waiting ? (
        <button type="button" onClick={onResume} className={BUTTON}>
          <Play aria-hidden className="size-3.5" />
          {t("session.interrupt.resume")}
        </button>
      ) : limit.resumeAtReset ? (
        <button
          type="button"
          title={t("notice.usage.cancel_auto_resume")}
          onClick={() => onResumeAtReset?.(false)}
          className={`${BUTTON} text-amber-400`}
        >
          <Clock aria-hidden className="size-3.5" />
          {t("notice.usage.resuming_at_reset")}
        </button>
      ) : (
        <button
          type="button"
          title={t("notice.usage.resume_once_reset")}
          onClick={() => onResumeAtReset?.(true)}
          className={BUTTON}
        >
          <Clock aria-hidden className="size-3.5" />
          {t("notice.usage.resume_at_reset")}
        </button>
      )}
    </>
  );
}
