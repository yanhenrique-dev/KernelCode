import {
  automationScheduleLabel,
  isScheduleKind,
  nextAutomationRunAt,
} from "../../automations/model/automations";
import { t as enT, type Translate } from "../../../shared/lib/locale";
import type { Habit, HabitDraft, HabitSchedule } from "./monoHabitsTypes";

const enTranslate: Translate = (key, vars) => enT("en", key, vars);

export function habitScheduleLabel(
  schedule: HabitSchedule,
  tr: Translate = enTranslate,
): string {
  return automationScheduleLabel(schedule, tr);
}

export function nextHabitRunAt(schedule: HabitSchedule, after: number): number {
  return nextAutomationRunAt(schedule, after);
}

/** Validates a schedule from the CLI; times are local. */
export function habitSchedule(value: unknown): HabitSchedule {
  if (!value || typeof value !== "object")
    throw new Error(
      'schedule must be an object like {"kind":"weekdays","time":"09:00"}',
    );
  const input = value as Record<string, unknown>;
  const kind = input.kind;
  if (typeof kind !== "string" || !isScheduleKind(kind))
    throw new Error("schedule.kind must be hourly, daily, weekdays or weekly");
  const time = input.time ?? "09:00";
  if (typeof time !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))
    throw new Error('schedule.time must be 24-hour "HH:MM"');
  const minute = input.minute ?? 0;
  if (
    typeof minute !== "number" ||
    !Number.isInteger(minute) ||
    minute < 0 ||
    minute > 59
  )
    throw new Error("schedule.minute must be 0-59");
  const dayOfWeek = input.dayOfWeek ?? 1;
  if (
    typeof dayOfWeek !== "number" ||
    !Number.isInteger(dayOfWeek) ||
    dayOfWeek < 0 ||
    dayOfWeek > 6
  )
    throw new Error("schedule.dayOfWeek must be 0 (Sunday) to 6");
  const unknown = Object.keys(input).filter(
    (key) => !["kind", "time", "minute", "dayOfWeek"].includes(key),
  );
  if (unknown.length)
    throw new Error(`Unknown schedule fields: ${unknown.join(", ")}`);
  return {
    scheduleKind: kind,
    time,
    minute,
    dayOfWeek,
  };
}

/** A new, enabled habit first due at its next time after `now`. */
export function newHabit(draft: HabitDraft, now: number): Habit {
  return {
    id: crypto.randomUUID(),
    ...draft,
    enabled: true,
    createdAt: now,
    nextRunAt: nextHabitRunAt(draft.schedule, now),
  };
}
