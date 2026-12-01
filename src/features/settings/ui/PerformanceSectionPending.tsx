/** Saved boot switches the running process has not picked up yet. */

import { useLocale } from "../../../shared/lib/locale";
import { SecondaryButton } from "../../../shared/ui/SecondaryButton";
import type { PerformancePrefs } from "../data/performance";
import { CHANGE_LABEL, changeValue } from "./performanceFormat";

export function PerformanceSectionPending({
  changed,
  prefs,
  restarting,
  restartFailed,
  onDiscard,
  onRestart,
}: {
  changed: Array<keyof PerformancePrefs>;
  prefs: PerformancePrefs;
  restarting: boolean;
  restartFailed: boolean;
  onDiscard: () => void;
  onRestart: () => void;
}) {
  const { t } = useLocale();

  return (
    <div className="px-4 pb-3.5">
      <div className="rounded-lg border border-amber-500/20 bg-amber-500/5 p-3">
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-[12px] text-amber-200/90">
              <span
                aria-hidden="true"
                className="size-1.5 rounded-full bg-amber-400"
              />
              {changed.length === 1
                ? t("settings.general.performance.pending.one")
                : t("settings.general.performance.pending.many", {
                    count: changed.length,
                  })}
            </div>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {changed.map((key) => (
                <code
                  key={key}
                  className="rounded border border-amber-500/15 px-1.5 py-0.5 font-mono text-[9px] text-amber-300/75"
                >
                  {t(CHANGE_LABEL[key])}:{" "}
                  {changeValue(t, key, prefs[key])}
                </code>
              ))}
            </div>
            <p className="mt-1.5 text-[11px] text-content/40">
              {t("settings.general.performance.pending.hint")}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
            <SecondaryButton onClick={onDiscard}>
              {t("settings.general.performance.pending.discard")}
            </SecondaryButton>
            <SecondaryButton emphasis disabled={restarting} onClick={onRestart}>
              {t("settings.general.hardware_acceleration.restart_now")}
            </SecondaryButton>
          </div>
        </div>
        {restartFailed ? (
          <p role="alert" className="mt-2 text-[11px] text-red-400">
            {t("settings.general.hardware_acceleration.restart_failed")}
          </p>
        ) : null}
      </div>
    </div>
  );
}
