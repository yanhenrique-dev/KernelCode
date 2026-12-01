import type { Translate } from "../../../shared/lib/locale";
import type { Consumers, OwnedProcess } from "./resourcePressureTypes";

/** NumberFormat instances are immutable; reuse them across polls and rows. */
const memoryFormatters = new Map<string, Intl.NumberFormat>();

function memoryFormatter(locale: string, maximumFractionDigits: number) {
  const key = `${locale}:${maximumFractionDigits}`;
  let formatter = memoryFormatters.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, { maximumFractionDigits });
    memoryFormatters.set(key, formatter);
  }
  return formatter;
}

export function formatMemory(bytes: number, locale: string): string {
  const mb = bytes / 1024 / 1024;
  if (mb >= 1024) return `${memoryFormatter(locale, 1).format(mb / 1024)} GB`;
  if (mb < 1) return "<1 MB";
  return `${memoryFormatter(locale, 0).format(mb)} MB`;
}

export type MemoryUsage = {
  used: number;
  total: number;
  available: number;
  percent: number;
};

type MemoryReadings = {
  memoryTotal: number | null;
  memoryAvailable: number | null;
};

/** The bar only renders when both readings and a usable total exist. */
export function memoryUsage(pressure: MemoryReadings): MemoryUsage | null {
  const { memoryTotal: total, memoryAvailable: available } = pressure;
  if (total == null || available == null) return null;
  const used = Math.max(0, total - available);
  const percent = total
    ? Math.min(100, Math.round((used / total) * 100))
    : null;
  return percent == null ? null : { used, total, available, percent };
}

export function pressureReasons(
  pressure: { reasons: string[] },
  t: Translate,
): string[] {
  return pressure.reasons.map((reason) =>
    reason === "CPU saturation"
      ? t("notice.resource.reason.cpu")
      : reason === "Memory pressure"
        ? t("notice.resource.reason.memory")
        : t("notice.resource.reason.slow"),
  );
}

/** Groups preserve the sampler's session order; rows keep their poll order. */
export function groupProcesses(
  processes: OwnedProcess[],
): Map<string, OwnedProcess[]> {
  const groups = new Map<string, OwnedProcess[]>();
  for (const process of processes) {
    const group = groups.get(process.sessionId);
    if (group) group.push(process);
    else groups.set(process.sessionId, [process]);
  }
  return groups;
}

export function hasConsumerRows(consumers: Consumers): boolean {
  return consumers.memory.length > 0 || consumers.cpu.length > 0;
}
