import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { useLocale } from "../../../shared/lib/locale";
import { copyText } from "../../../platform/tauri/clipboard";
import { relaunch } from "../../../platform/tauri/updater";
import {
  measureFrameRate,
  probeGpuRenderer,
  suggestCompatibilityPreset,
  webkitGtkVersion,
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
import { Group } from "./controls";
import { compatibilityPrefs } from "./performanceFormat";
import { buildPerformanceDiagnostic } from "./PerformanceSectionDiagnostics";
import {
  PerformanceSectionGpuCard,
  type PerformanceSectionTestState,
} from "./PerformanceSectionGpuCard";
import { PerformanceSectionPending } from "./PerformanceSectionPending";
import { PerformanceSectionSwitches } from "./PerformanceSectionSwitches";
import { useOptimisticPrefs } from "./useOptimisticPrefs";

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
  const [test, setTest] = useState<PerformanceSectionTestState>({
    running: false,
    measured: false,
    summary: null,
  });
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

  const diagnostic = buildPerformanceDiagnostic({
    probe,
    host,
    screen,
    summary: test.summary,
    applied,
    locale,
  });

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
      <PerformanceSectionGpuCard
        probe={probe}
        host={host}
        applied={applied}
        effects={effects}
        screen={screen}
        pending={pending}
        hardwareAcceleration={boot.hardwareAcceleration}
        test={test}
        copied={copied}
        onRunTest={() => void runTest()}
        onCopy={() => void copyDiagnostic()}
      />
      <PerformanceSectionSwitches
        prefs={snapshot.current}
        loaded={loaded}
        webkitVersion={webkitVersion}
        suggested={suggested}
        onUpdatePrefs={updatePrefs}
        onApplyCompatibility={applyCompatibility}
      />
      {changed.length ? (
        <PerformanceSectionPending
          changed={changed}
          prefs={snapshot.current}
          restarting={restarting}
          restartFailed={restartFailed}
          onDiscard={discard}
          onRestart={restart}
        />
      ) : null}
    </Group>
  );
}
