import { getIntlLocale, useLocale } from "../../../shared/lib/locale";
import { formatMemory } from "./resourcePressureView";
import type { Consumers, ConsumerTab } from "./resourcePressureTypes";

type Props = {
  consumers: Consumers;
  tab: ConsumerTab;
  onTabChange: (tab: ConsumerTab) => void;
};

/** Applications outside KernelCode that account for the current pressure. */
export function ResourcePressureConsumers({
  consumers,
  tab,
  onTabChange,
}: Props) {
  const { locale, t } = useLocale();
  const intlLocale = getIntlLocale(locale);
  const rows = tab === "memory" ? consumers.memory : consumers.cpu;
  return (
    <section className="mt-4" aria-label={t("notice.resource.consumers.title")}>
      <div className="mb-1 flex items-center justify-between gap-2">
        <p className="text-[11px] font-medium text-content/45">
          {t("notice.resource.consumers.title")}
        </p>
        <div
          role="group"
          aria-label={t("notice.resource.consumers.title")}
          className="flex items-center gap-0.5 rounded-md bg-content/[0.05] p-0.5"
        >
          {(["memory", "cpu"] as const).map((nextTab) => (
            <button
              key={nextTab}
              type="button"
              aria-pressed={tab === nextTab}
              onClick={() => onTabChange(nextTab)}
              className={`rounded px-1.5 py-0.5 text-[11px] ${
                tab === nextTab
                  ? "bg-content/10 text-content/80"
                  : "text-content/40 hover:text-content/65"
              }`}
            >
              {t(
                nextTab === "memory"
                  ? "notice.resource.consumers.memory"
                  : "notice.resource.consumers.cpu",
              )}
            </button>
          ))}
        </div>
      </div>
      <div
        role="list"
        aria-label={t("notice.resource.consumers.title")}
        className="divide-y divide-stroke/60"
      >
        {rows.map((row) => (
          <div
            key={row.name}
            role="listitem"
            data-resource-consumer={row.name}
            className="flex items-center gap-2 py-1.5 text-[12px]"
          >
            <span
              className="min-w-0 flex-1 truncate"
              title={`${row.name}${row.processes > 1 ? ` · ${t("notice.resource.processes_many", { count: row.processes })}` : ""}`}
            >
              {row.name}
              {row.processes > 1 ? (
                <span className="ml-1 text-[10px] text-content/35">
                  ×{row.processes}
                </span>
              ) : null}
            </span>
            {row.own ? (
              <span
                className="shrink-0 rounded bg-content/[0.06] px-1 py-0.5 text-[9.5px] font-medium text-content/45"
                title={t("notice.resource.consumers.own")}
              >
                KernelCode
              </span>
            ) : null}
            <span className="w-14 shrink-0 text-right tabular-nums text-content/60">
              {tab === "memory"
                ? formatMemory(row.memoryBytes, intlLocale)
                : `${Math.round(row.cpuPercent)}%`}
            </span>
            <span className="w-12 shrink-0 text-right text-[11px] tabular-nums text-content/35">
              {tab === "memory"
                ? `${Math.round(row.cpuPercent)}%`
                : formatMemory(row.memoryBytes, intlLocale)}
            </span>
          </div>
        ))}
      </div>
      <p className="mt-1 text-[10px] leading-snug text-content/30">
        {t("notice.resource.consumers.hint")}
      </p>
    </section>
  );
}
