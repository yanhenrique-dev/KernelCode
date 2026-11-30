import { invoke } from "./invoke";

const POLL_MS = 2000;

/**
 * Turns new `kernelcode:*` measures into JSON lines. Exported so the parsing
 * stays testable without a Tauri process.
 */
export function newPerfLines(
  entries: readonly PerformanceEntry[],
  sent: Set<string>,
): string[] {
  const lines: string[] = [];
  for (const entry of entries) {
    if (!entry.name.startsWith("kernelcode:")) continue;
    const key = `${entry.name}|${entry.startTime}|${entry.duration}`;
    if (sent.has(key)) continue;
    sent.add(key);
    const detail = (entry as PerformanceMeasure).detail;
    lines.push(
      JSON.stringify({
        name: entry.name,
        startTime: Math.round(entry.startTime * 10) / 10,
        durationMs: Math.round(entry.duration * 10) / 10,
        detail: detail ?? null,
        at: new Date().toISOString(),
      }),
    );
  }
  return lines;
}

let started = false;

/**
 * Opt-in measurement. The Rust side only accepts records when the process was
 * launched with `KERNELCODE_PERF=1`, so a normal session writes nothing.
 */
export async function startPerfLog(): Promise<void> {
  if (started) return;
  started = true;
  const enabled = await invoke<boolean>("perf_enabled").catch(() => false);
  if (!enabled) return;
  const sent = new Set<string>();
  const flush = () => {
    for (const line of newPerfLines(
      performance.getEntriesByType("measure"),
      sent,
    ))
      void invoke("perf_record", { line }).catch(() => undefined);
  };
  flush();
  window.setInterval(flush, POLL_MS);
  window.addEventListener("pagehide", flush);
}
