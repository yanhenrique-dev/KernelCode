/** The GPU status card: renderer, frame benchmark and inherited switches. */

import { useLocale } from "../../../shared/lib/locale";
import { Copy, Gauge, Loader } from "../../../shared/ui/icons";
import { SecondaryButton } from "../../../shared/ui/SecondaryButton";
import type {
  AppliedSwitch,
  RenderHostInfo,
} from "../data/performance";
import type { VisualEffectsPreference } from "../data/visualEffects";
import type { FrameSummary, GpuProbe } from "../model/gpuDiagnostics";
import { EFFECT_LABEL, sessionLabel } from "./performanceFormat";
import {
  formatPerformanceNumber,
  type PerformanceSectionScreen,
} from "./PerformanceSectionDiagnostics";

export type PerformanceSectionTestState = {
  running: boolean;
  measured: boolean;
  summary: FrameSummary | null;
};

export function PerformanceSectionGpuCard({
  probe,
  host,
  applied,
  effects,
  screen,
  pending,
  hardwareAcceleration,
  test,
  copied,
  onRunTest,
  onCopy,
}: {
  probe: GpuProbe;
  host: RenderHostInfo;
  applied: AppliedSwitch[];
  effects: VisualEffectsPreference;
  screen: PerformanceSectionScreen;
  pending: boolean;
  /** The boot value, which is what the running process actually uses. */
  hardwareAcceleration: boolean;
  test: PerformanceSectionTestState;
  copied: "idle" | "done" | "failed";
  onRunTest: () => void;
  onCopy: () => void;
}) {
  const { t, locale } = useLocale();
  const number = (value: number) => formatPerformanceNumber(value, locale);
  const disabled = !hardwareAcceleration;
  const tone =
    disabled || probe.software ? "warn" : probe.renderer ? "ok" : "muted";
  const status = disabled
    ? t("settings.general.performance.status.disabled")
    : probe.software
      ? t("settings.general.performance.status.software")
      : t("settings.general.performance.status.active");
  const renderer =
    probe.renderer ??
    t("settings.general.performance.status.renderer_unknown");

  return (
    <div className="border-b border-content/5 px-4 py-3.5">
      <div className="rounded-lg border border-content/10 bg-content/2 p-3">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                aria-hidden="true"
                className={`size-1.5 shrink-0 rounded-full ${
                  tone === "ok"
                    ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.6)]"
                    : tone === "warn"
                      ? "bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.5)]"
                      : "bg-content/30"
                }`}
              />
              <span className="text-[13px] font-medium text-content">
                {status}
              </span>
              {host.sessionType ? (
                <span className="rounded border border-content/10 px-1.5 py-px text-[9px] text-content/45">
                  {sessionLabel(host.sessionType)}
                </span>
              ) : null}
              {pending ? (
                <span className="rounded border border-amber-500/25 bg-amber-500/8 px-1.5 py-px text-[9px] uppercase tracking-wide text-amber-300/90">
                  {t("settings.general.performance.status.restart_pending")}
                </span>
              ) : null}
            </div>
            <p
              className="mt-1 truncate font-mono text-[11px] text-content/50"
              title={probe.renderer ?? undefined}
            >
              {renderer}
            </p>
          </div>
          <div className="shrink-0 text-right">
            <div className="font-mono text-[20px] leading-none text-content">
              {test.summary ? number(test.summary.fps) : "—"}
              <span className="ml-1 text-[10px] text-content/35">fps</span>
            </div>
            <div className="mt-1 font-mono text-[10px] text-content/35">
              {test.summary
                ? `p95 ${number(test.summary.p95Ms)} ms`
                : t("settings.general.performance.test.hint")}
            </div>
          </div>
        </div>

        <dl className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-md border border-content/10 bg-content/10 sm:grid-cols-4">
          <Stat
            label={t("settings.general.performance.stat.session")}
            value={sessionLabel(host.sessionType)}
          />
          <Stat
            label={t("settings.general.performance.stat.screen")}
            value={screen ? `${screen.width} × ${screen.height}` : "—"}
          />
          <Stat
            label={t("settings.general.performance.stat.scale")}
            value={screen ? `${number(screen.scale)}×` : "—"}
          />
          <Stat
            label={t("settings.general.performance.stat.effects")}
            value={t(EFFECT_LABEL[effects])}
          />
        </dl>

        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <SecondaryButton emphasis disabled={test.running} onClick={onRunTest}>
            {test.running ? (
              <Loader className="size-3 animate-spin" aria-hidden />
            ) : (
              <Gauge aria-hidden className="size-3" />
            )}
            {test.running
              ? t("settings.general.performance.test.running")
              : test.measured
                ? t("settings.general.performance.test.again")
                : t("settings.general.performance.test.label")}
          </SecondaryButton>
          <SecondaryButton onClick={onCopy}>
            <Copy aria-hidden className="size-3" />
            {copied === "done"
              ? t("settings.general.performance.copy.done")
              : copied === "failed"
                ? t("settings.general.performance.copy.failed")
                : t("settings.general.performance.copy.label")}
          </SecondaryButton>
          <span className="ml-auto text-[10px] text-content/35">
            {applied.length
              ? t("settings.general.performance.env.applied", {
                  count: applied.length,
                })
              : t("settings.general.performance.env.default")}
          </span>
        </div>

        {test.measured ? (
          <div
            role="status"
            className={`mt-2 flex items-center gap-2 rounded border px-2 py-1 font-mono text-[10px] ${
              test.summary
                ? "border-emerald-500/20 bg-emerald-500/5 text-emerald-300/80"
                : "border-amber-500/20 bg-amber-500/5 text-amber-300/80"
            }`}
          >
            <span
              aria-hidden="true"
              className={`size-1 rounded-full ${test.summary ? "bg-emerald-400" : "bg-amber-400"}`}
            />
            {test.summary
              ? t("settings.general.performance.test.result", {
                  fps: number(test.summary.fps),
                  p95: number(test.summary.p95Ms),
                  slow: test.summary.slowFrames,
                })
              : t("settings.general.performance.test.unavailable")}
          </div>
        ) : null}

        {applied.length ? (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] text-content/35">
              {t("settings.general.performance.env.label")}
            </span>
            {applied.map((entry) => (
              <code
                key={entry.key}
                className="rounded border border-content/10 bg-content/5 px-1.5 py-0.5 font-mono text-[9px] text-content/55"
                title={`${entry.key}=${entry.value}`}
              >
                {entry.key}={entry.value}
                <span className="ml-1 text-content/30">
                  {entry.source === "app"
                    ? t("settings.general.performance.env.app")
                    : t("settings.general.performance.env.environment")}
                </span>
              </code>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 bg-background-base px-2.5 py-2">
      <dt className="font-mono text-[9px] tracking-[0.08em] text-content/35 uppercase">
        {label}
      </dt>
      <dd className="mt-0.5 truncate text-[11px] text-content/80">{value}</dd>
    </div>
  );
}
