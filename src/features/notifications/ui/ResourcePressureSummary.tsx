import { Check, CircleAlert } from "../../../shared/ui/icons";
import { getIntlLocale, useLocale } from "../../../shared/lib/locale";
import { formatMemory, type MemoryUsage } from "./resourcePressureView";

type Props = {
  active: boolean;
  reasons: string[];
  showCpu: boolean;
  cpuPercent: number | null;
  memory: MemoryUsage | null;
};

/** Severity, translated reasons, and the memory/CPU readings behind them. */
export function ResourcePressureSummary({
  active,
  reasons,
  showCpu,
  cpuPercent,
  memory,
}: Props) {
  const { locale, t } = useLocale();
  const intlLocale = getIntlLocale(locale);
  return (
    <div className="flex items-start gap-2.5 rounded-lg bg-content/[0.04] px-3 py-2.5">
      {active ? (
        <CircleAlert
          className="mt-0.5 size-4 shrink-0 text-amber-500 dark:text-amber-400"
          aria-hidden="true"
        />
      ) : (
        <Check
          className="mt-0.5 size-4 shrink-0 text-emerald-500"
          aria-hidden="true"
        />
      )}
      <div className="min-w-0">
        <p className="text-[12px] font-medium">
          {active ? reasons.join(" · ") : t("notice.resource.back_to_normal")}
        </p>
        <p className="mt-0.5 text-[12px] leading-relaxed text-content/55">
          {active
            ? t("notice.resource.active_desc")
            : t("notice.resource.cleared_desc")}
        </p>
        {memory ? (
          <div className="mt-2">
            <div
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={memory.percent}
              aria-label={t("notice.resource.memory_usage")}
              className="h-1.5 overflow-hidden rounded-full bg-content/10"
            >
              <div
                className={`h-full w-full origin-left rounded-full transition-transform duration-300 ${
                  memory.percent >= 90 ? "bg-red-400" : "bg-amber-400"
                }`}
                style={{ transform: `scaleX(${memory.percent / 100})` }}
              />
            </div>
            <p className="mt-1 text-[11px] tabular-nums text-content/45">
              {t("notice.resource.memory_line", {
                used: formatMemory(memory.used, intlLocale),
                total: formatMemory(memory.total, intlLocale),
                free: formatMemory(memory.available, intlLocale),
              })}
            </p>
          </div>
        ) : null}
        {active && showCpu && cpuPercent != null ? (
          <p className="mt-1 text-[11px] tabular-nums text-content/45">
            {t("notice.resource.cpu_line", {
              percent: Math.round(cpuPercent),
            })}
          </p>
        ) : null}
      </div>
    </div>
  );
}
