import { invokeCommand } from "../../../platform/tauri/commands";
import { invoke } from "../../../platform/tauri/invoke";

/**
 * WebKitGTK switches read by the Rust side before the webview boots; they
 * only take effect on the next launch.
 */
export type PerformancePrefs = {
  hardwareAcceleration: boolean;
  disableDmabufRenderer: boolean;
  forceVblankTimer: boolean;
};

export type AppliedSwitch = {
  key: string;
  value: string;
  source: "app" | "environment";
};

export type RenderHostInfo = {
  sessionType: string | null;
  desktop: string | null;
};

/** Saved values plus the ones the running process booted with. */
export type PerformanceSnapshot = {
  current: PerformancePrefs;
  boot: PerformancePrefs;
};

// Keep in sync with PerformancePrefs::default() in
// src-tauri/src/performance.rs (pinned by its defaults test).
export const PERFORMANCE_DEFAULT: PerformancePrefs = {
  hardwareAcceleration: true,
  disableDmabufRenderer: false,
  forceVblankTimer: false,
};

export function loadPerformanceSnapshot(): Promise<PerformanceSnapshot> {
  return invoke<PerformanceSnapshot>("performance_prefs");
}

export function savePerformancePrefs(
  prefs: PerformancePrefs,
  expected: PerformancePrefs,
): Promise<void> {
  return invokeCommand("set_performance_prefs", { prefs, expected });
}

export async function loadAppliedPerformanceSwitches(): Promise<
  AppliedSwitch[]
> {
  const value = await invoke<AppliedSwitch[]>("performance_applied_env");
  return Array.isArray(value) ? value : [];
}

export async function loadRenderHostInfo(): Promise<RenderHostInfo> {
  const value = await invoke<RenderHostInfo>("render_host_info");
  return {
    sessionType:
      typeof value?.sessionType === "string" ? value.sessionType : null,
    desktop: typeof value?.desktop === "string" ? value.desktop : null,
  };
}

/** True when a switch is saved but the running app still uses the old value. */
export function performanceRestartPending(
  snapshot: PerformanceSnapshot,
): boolean {
  return (
    snapshot.current.hardwareAcceleration !==
      snapshot.boot.hardwareAcceleration ||
    snapshot.current.disableDmabufRenderer !==
      snapshot.boot.disableDmabufRenderer ||
    snapshot.current.forceVblankTimer !== snapshot.boot.forceVblankTimer
  );
}

/** The switches the running process has not picked up yet. */
export function pendingPerformanceChanges(
  snapshot: PerformanceSnapshot,
): Array<keyof PerformancePrefs> {
  // `snapshot.current` has exactly the declared keys; the cast only recovers
  // the key type that `Object.keys` erases.
  return (
    Object.keys(snapshot.current) as Array<keyof PerformancePrefs>
  ).filter((key) => snapshot.current[key] !== snapshot.boot[key]);
}
