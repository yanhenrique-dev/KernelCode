import type {
  AutomationDraft,
  AutomationTrigger,
} from "./automationsTypes";

const YEAR_MS = 365 * 24 * 60 * 60 * 1000;

export function nextTriggersRunAt(
  triggers: readonly AutomationTrigger[],
  after = Date.now(),
): number {
  const times = triggers.filter((trigger) => trigger.kind === "time");
  if (times.length === 0) return after + YEAR_MS;
  return Math.min(
    ...times.map((trigger) => nextAutomationRunAt(trigger, after)),
  );
}

export function overdueTriggerOccurrences(
  triggers: readonly AutomationTrigger[],
  firstRunAt: number,
  now: number,
  limit = 100,
): Array<{ scheduledFor: number; nextRunAt: number }> {
  const occurrences: Array<{ scheduledFor: number; nextRunAt: number }> = [];
  let scheduledFor = firstRunAt;
  while (scheduledFor <= now && occurrences.length < limit) {
    const nextRunAt = nextTriggersRunAt(triggers, scheduledFor);
    if (nextRunAt <= scheduledFor) break;
    occurrences.push({ scheduledFor, nextRunAt });
    scheduledFor = nextRunAt;
  }
  return occurrences;
}

export function nextAutomationRunAt(
  schedule: Pick<
    AutomationDraft,
    "scheduleKind" | "minute" | "time" | "dayOfWeek"
  >,
  after = Date.now(),
): number {
  const start = new Date(after);
  start.setSeconds(0, 0);
  const [hour, minute] = parseClockTime(schedule.time);
  if (schedule.scheduleKind === "hourly") {
    const candidate = new Date(start);
    candidate.setMinutes(clampClockValue(schedule.minute, 0, 59), 0, 0);
    if (candidate.getTime() <= after)
      candidate.setHours(candidate.getHours() + 1);
    return candidate.getTime();
  }

  const candidate = new Date(start);
  candidate.setHours(hour, minute, 0, 0);
  if (schedule.scheduleKind === "daily") {
    if (candidate.getTime() <= after)
      candidate.setDate(candidate.getDate() + 1);
    return candidate.getTime();
  }
  if (schedule.scheduleKind === "weekdays") {
    if (candidate.getTime() <= after)
      candidate.setDate(candidate.getDate() + 1);
    while (candidate.getDay() === 0 || candidate.getDay() === 6) {
      candidate.setDate(candidate.getDate() + 1);
    }
    return candidate.getTime();
  }

  const day = clampClockValue(schedule.dayOfWeek, 0, 6);
  let days = (day - candidate.getDay() + 7) % 7;
  if (days === 0 && candidate.getTime() <= after) days = 7;
  candidate.setDate(candidate.getDate() + days);
  return candidate.getTime();
}

export function parseClockTime(value: string): [number, number] {
  const [hour, minute] = value.split(":").map(Number);
  return [clampClockValue(hour, 0, 23), clampClockValue(minute, 0, 59)];
}

export function clampClockValue(
  value: number,
  min: number,
  max: number,
): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.trunc(value)));
}
