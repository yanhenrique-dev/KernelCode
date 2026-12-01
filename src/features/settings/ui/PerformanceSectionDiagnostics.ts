/** Locale-aware formatting and the plain-text diagnostics copied from the card. */

import type { AppliedSwitch, RenderHostInfo } from "../data/performance";
import type { FrameSummary, GpuProbe } from "../model/gpuDiagnostics";

export type PerformanceSectionScreen = {
  width: number;
  height: number;
  scale: number;
} | null;

// `toLocaleString` builds a new formatter on every call; this panel formats a
// handful of values on each render, so reuse one per locale.
const numberFormats = new Map<string, Intl.NumberFormat>();

export function formatPerformanceNumber(value: number, locale: string): string {
  let format = numberFormats.get(locale);
  if (!format) {
    format = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
    numberFormats.set(locale, format);
  }
  return format.format(value);
}

export function buildPerformanceDiagnostic({
  probe,
  host,
  screen,
  summary,
  applied,
  locale,
}: {
  probe: GpuProbe;
  host: RenderHostInfo;
  screen: PerformanceSectionScreen;
  summary: FrameSummary | null;
  applied: AppliedSwitch[];
  locale: string;
}): string {
  const number = (value: number) => formatPerformanceNumber(value, locale);
  return [
    "KernelCode · GPU diagnostics",
    `renderer: ${probe.renderer ?? "unknown"}`,
    `vendor: ${probe.vendor ?? "unknown"}`,
    `webgl: ${probe.webgl}`,
    `software: ${probe.software}`,
    `session: ${host.sessionType ?? "unknown"}`,
    `desktop: ${host.desktop ?? "unknown"}`,
    `screen: ${screen ? `${screen.width}x${screen.height}` : "unknown"} @ ${screen ? number(screen.scale) : "?"}x`,
    `fps: ${summary ? number(summary.fps) : "not measured"}`,
    `p95: ${summary ? `${number(summary.p95Ms)} ms` : "not measured"}`,
    `switches: ${
      applied.length
        ? applied
            .map((entry) => `${entry.key}=${entry.value} (${entry.source})`)
            .join(", ")
        : "default"
    }`,
  ].join("\n");
}
