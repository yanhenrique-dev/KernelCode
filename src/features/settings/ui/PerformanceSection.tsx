import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { useLocale } from "../../../shared/lib/locale";
import { copyText } from "../../../platform/tauri/clipboard";
import { Copy, Gauge, Loader } from "../../../shared/ui/icons";
import { SecondaryButton } from "../../../shared/ui/SecondaryButton";
import { relaunch } from "../../../platform/tauri/updater";
import {
  measureFrameRate,
  probeGpuRenderer,
  suggestCompatibilityPreset,
  webkitGtkVersion,
  type FrameSummary,
} from "../model/gpuDiagnostics";
import {
  loadAppliedPerformanceSwitches,
  loadPerformanceSnapshot,
  loadRenderHostInfo,
  pendingPerformanceChanges,
  PERFORMANCE_DEFAULT,
  performanceRestartPending,
  savePerformancePrefs,
  type AppliedSwitch,
  type PerformancePrefs,
  type PerformanceSnapshot,
  type RenderHostInfo,
} from "../data/performance";
import {
  loadVisualEffectsPreference,
  subscribeVisualEffects,
} from "../data/visualEffects";
import { Group, Row, Segmented, Toggle } from "./controls";
import {
  CHANGE_LABEL,
  changeValue,
  compatibilityPrefs,
  dmaBufDescriptionKey,
  EFFECT_LABEL,
  sessionLabel,
} from "./performanceFormat";
import { useOptimisticPrefs } from "./useOptimisticPrefs";

// `toLocaleString` builds a new formatter on every call; this panel formats a
// handful of values on each render, so reuse one per locale.
const numberFormats = new Map<string, Intl.NumberFormat>();

function formatNumber(value: number, locale: string): string {
  let format = numberFormats.get(locale);
  if (!format) {
    format = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
    numberFormats.set(locale, format);
  }
  return format.format(value);
}

// The compatibility helpers are tested through this module's public path.
export { compatibilityPrefs, dmaBufDescriptionKey } from "./performanceFormat";

/**
 * WebKitGTK switches that need a new process. The Rust side reads them before
 * the webview boots, so the UI compares saved values with the boot snapshot
 * and reports the environment the running process inherited.
 */
export function PerformanceSection() {
  const { t, locale } = useLocale();
  const [probe] = useState(() => probeGpuRenderer());
  const [host, setHost] = useState<RenderHostInfo>({
    sessionType: null,
    desktop: null,
  });
  const [applied, setApplied] = useState<AppliedSwitch[]>([]);
  const [test, setTest] = useState<{
    running: boolean;
    measured: boolean;
    summary: FrameSummary | null;
  }>({ running: false, measured: false, summary: null });
  const [copied, setCopied] = useState<"idle" | "done" | "failed">("idle");
  const [restartFailed, setRestartFailed] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  const effects = useSyncExternalStore(
    subscribeVisualEffects,
    loadVisualEffectsPreference,
  );
  const {
    value: snapshot,
    loaded,
    error: saveError,
    update,
  } = useOptimisticPrefs<PerformanceSnapshot>({
    load: loadPerformanceSnapshot,
    save: (next, previous) =>
      savePerformancePrefs(next.current, previous.current),
    fallback: {
      current: { ...PERFORMANCE_DEFAULT },
      boot: { ...PERFORMANCE_DEFAULT },
    },
  });

  useEffect(() => {
    let alive = true;
    void loadRenderHostInfo()
      .then((next) => {
        if (alive) setHost(next);
      })
      .catch(() => undefined);
    void loadAppliedPerformanceSwitches()
      .then((next) => {
        if (alive) setApplied(next);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const updatePrefs = (patch: Partial<PerformancePrefs>) =>
    update((previous) => ({
      ...previous,
      current: { ...previous.current, ...patch },
    }));

  const pending = performanceRestartPending(snapshot);
  const changed = pendingPerformanceChanges(snapshot);
  const boot = snapshot.boot;
  const disabled = !boot.hardwareAcceleration;
  const tone = disabled || probe.software ? "warn" : probe.renderer ? "ok" : "muted";
  const status = disabled
    ? t("settings.general.performance.status.disabled")
    : probe.software
      ? t("settings.general.performance.status.software")
      : t("settings.general.performance.status.active");
  const renderer = probe.renderer ?? t("settings.general.performance.status.renderer_unknown");
  const number = (value: number) => formatNumber(value, locale);
  const screen =
    typeof window === "undefined"
      ? null
      : {
          width: window.screen.width,
          height: window.screen.height,
          scale: window.devicePixelRatio,
        };
  const webkitVersion = webkitGtkVersion(
    typeof navigator === "undefined" ? "" : navigator.userAgent,
  );
  const suggested = suggestCompatibilityPreset(probe, test.summary);
  const applyCompatibility = () =>
    updatePrefs(compatibilityPrefs(webkitVersion));

  const runTest = async () => {
    setTest({ running: true, measured: false, summary: null });
    const summary = await measureFrameRate();
    // A frame measurement outlives the page when it closes mid-test.
    if (!mountedRef.current) return;
    setTest({ running: false, measured: true, summary });
  };

  const diagnostic = [
    "KernelCode · GPU diagnostics",
    `renderer: ${probe.renderer ?? "unknown"}`,
    `vendor: ${probe.vendor ?? "unknown"}`,
    `webgl: ${probe.webgl}`,
    `software: ${probe.software}`,
    `session: ${host.sessionType ?? "unknown"}`,
    `desktop: ${host.desktop ?? "unknown"}`,
    `screen: ${screen ? `${screen.width}x${screen.height}` : "unknown"} @ ${screen ? number(screen.scale) : "?"}x`,
    `fps: ${test.summary ? number(test.summary.fps) : "not measured"}`,
    `p95: ${test.summary ? `${number(test.summary.p95Ms)} ms` : "not measured"}`,
    `switches: ${
      applied.length
        ? applied
            .map((entry) => `${entry.key}=${entry.value} (${entry.source})`)
            .join(", ")
        : "default"
    }`,
  ].join("\n");

  const copyDiagnostic = async () => {
    try {
      await copyText(diagnostic);
      setCopied("done");
    } catch {
      setCopied("failed");
    }
  };

  const discard = () =>
    update((previous) => ({
      ...previous,
      current: { ...previous.boot },
    }));

  const restart = () => {
    if (restarting) return;
    setRestartFailed(false);
    setRestarting(true);
    void relaunch()
      .catch(() => setRestartFailed(true))
      .finally(() => setRestarting(false));
  };

  return (
    <Group
      id="performance-gpu"
      title={t("settings.general.performance.title")}
      description={t("settings.general.performance.description")}
    >
      {saveError ? (
        <p role="alert" className="mx-4 mt-3 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[12px] text-amber-300">
          {t("settings.common.save_failed", { detail: saveError })}
        </p>
      ) : null}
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
              value={
                screen ? `${screen.width} × ${screen.height}` : "—"
              }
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
            <SecondaryButton
              emphasis
              disabled={test.running}
              onClick={() => void runTest()}
            >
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
            <SecondaryButton onClick={() => void copyDiagnostic()}>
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

      <Row
        id="hardware-acceleration"
        label={t("settings.general.hardware_acceleration.label")}
        description={
          <>
            {t("settings.general.hardware_acceleration.description")}
            <RestartHint />
          </>
        }
      >
        <Segmented
          label={t("settings.general.hardware_acceleration.label")}
          value={snapshot.current.hardwareAcceleration ? "auto" : "off"}
          options={[
            {
              value: "auto",
              label: t("settings.general.hardware_acceleration.option.auto"),
            },
            {
              value: "off",
              label: t("settings.general.hardware_acceleration.option.off"),
            },
          ]}
          onChange={(next) =>
            updatePrefs({ hardwareAcceleration: next === "auto" })
          }
          disabled={!loaded}
        />
      </Row>
      <Row
        id="disable-dmabuf-renderer"
        label={t("settings.general.disable_dmabuf_renderer.label")}
        description={
          <>
            {t(dmaBufDescriptionKey(webkitVersion))}
            <RestartHint />
          </>
        }
      >
        <Toggle
          label={t("settings.general.disable_dmabuf_renderer.label")}
          on={!snapshot.current.disableDmabufRenderer}
          onChange={(next) => updatePrefs({ disableDmabufRenderer: !next })}
          disabled={!loaded}
        />
      </Row>
      <Row
        id="force-vblank-timer"
        label={t("settings.general.force_vblank_timer.label")}
        description={
          <>
            {t("settings.general.force_vblank_timer.description")}
            <RestartHint />
          </>
        }
      >
        <Segmented
          label={t("settings.general.force_vblank_timer.label")}
          value={snapshot.current.forceVblankTimer ? "timer" : "auto"}
          options={[
            {
              value: "auto",
              label: t("settings.general.force_vblank_timer.option.auto"),
            },
            {
              value: "timer",
              label: t("settings.general.force_vblank_timer.option.timer"),
            },
          ]}
          onChange={(next) =>
            updatePrefs({ forceVblankTimer: next === "timer" })
          }
          disabled={!loaded}
        />
      </Row>

      {suggested ? (
        <div className="px-4 pb-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/20 bg-amber-500/5 p-3">
            <p className="min-w-0 flex-1 text-[12px] text-amber-200/90">
              {t("settings.general.performance.compatibility.suggestion")}
            </p>
            <SecondaryButton
              emphasis
              disabled={!loaded}
              onClick={applyCompatibility}
            >
              {t("settings.general.performance.compatibility.apply")}
            </SecondaryButton>
          </div>
        </div>
      ) : null}

      {changed.length ? (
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
                      {changeValue(t, key, snapshot.current[key])}
                    </code>
                  ))}
                </div>
                <p className="mt-1.5 text-[11px] text-content/40">
                  {t("settings.general.performance.pending.hint")}
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                <SecondaryButton onClick={discard}>
                  {t("settings.general.performance.pending.discard")}
                </SecondaryButton>
                <SecondaryButton emphasis disabled={restarting} onClick={restart}>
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
      ) : null}
    </Group>
  );
}

function RestartHint() {
  const { t } = useLocale();
  return (
    <span className="mt-1 block text-xs text-content/60">
      {t("settings.general.hardware_acceleration.requires_restart")}
    </span>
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
