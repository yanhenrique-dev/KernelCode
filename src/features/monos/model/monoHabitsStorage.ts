import { isScheduleKind } from "../../automations/model/automations";
import {
  MonoFileConflict,
  readAgentFile,
  writeAgentFile,
} from "./monoFiles";
import {
  HABIT_RUNS_KEPT,
  HABITS_MAX,
  type Habit,
  type HabitDraft,
  type HabitRun,
} from "./monoHabitsTypes";
import { newHabit } from "./monoHabitsSchedule";
import { afterRun, dueHabits } from "./monoHabitsExecution";

function field<T>(
  value: Record<string, unknown>,
  key: string,
  check: (v: unknown) => v is T,
): T | undefined {
  return check(value[key]) ? value[key] : undefined;
}
const isString = (v: unknown): v is string => typeof v === "string";
const isNumber = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v);

/** habits.json as written by the app; anything malformed is left out. */
export function parseHabits(text: string | null | undefined): Habit[] {
  if (!text?.trim()) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const habits: Habit[] = [];
  for (const raw of parsed) {
    if (!raw || typeof raw !== "object") continue;
    const value = raw as Record<string, unknown>;
    const schedule =
      value.schedule &&
      typeof value.schedule === "object" &&
      !Array.isArray(value.schedule)
        ? (value.schedule as Record<string, unknown>)
        : undefined;
    const id = field(value, "id", isString);
    const name = field(value, "name", isString);
    const instructions = field(value, "instructions", isString);
    const kind = schedule && field(schedule, "scheduleKind", isString);
    if (!id || !name || !instructions || !schedule || !kind) continue;
    if (!isScheduleKind(kind)) continue;
    const outcome = value.lastOutcome;
    habits.push({
      id,
      name,
      instructions,
      schedule: {
        scheduleKind: kind,
        minute: field(schedule, "minute", isNumber) ?? 0,
        time: field(schedule, "time", isString) ?? "09:00",
        dayOfWeek: field(schedule, "dayOfWeek", isNumber) ?? 1,
      },
      enabled: value.enabled !== false,
      createdAt: field(value, "createdAt", isNumber) ?? 0,
      nextRunAt: field(value, "nextRunAt", isNumber) ?? 0,
      ...(isNumber(value.lastRunAt) ? { lastRunAt: value.lastRunAt } : {}),
      ...(outcome === "posted" || outcome === "quiet" || outcome === "failed"
        ? { lastOutcome: outcome }
        : {}),
      ...(isString(value.lastError) ? { lastError: value.lastError } : {}),
      ...(Array.isArray(value.runs) ? { runs: parseRuns(value.runs) } : {}),
      ...(value.runRequested === true ? { runRequested: true } : {}),
      ...(isString(value.fromCard) ? { fromCard: value.fromCard } : {}),
    });
  }
  return habits;
}

function parseRuns(value: unknown[]): HabitRun[] {
  const runs: HabitRun[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== "object") continue;
    const run = raw as Record<string, unknown>;
    const outcome = run.outcome;
    if (
      !isNumber(run.at) ||
      (outcome !== "posted" && outcome !== "quiet" && outcome !== "failed")
    )
      continue;
    runs.push({
      at: run.at,
      durationMs: isNumber(run.durationMs) ? run.durationMs : 0,
      outcome,
      ...(isString(run.report) ? { report: run.report } : {}),
      ...(isString(run.error) ? { error: run.error } : {}),
    });
  }
  return runs.slice(0, HABIT_RUNS_KEPT);
}

export function serializeHabits(habits: Habit[]): string {
  return `${JSON.stringify(habits, null, 2)}\n`;
}

/** The Mono's habits from its folder. */
export async function loadHabits(monoId: string): Promise<Habit[]> {
  return parseHabits((await readAgentFile(monoId, "habits.json")).text);
}

/** Adds a habit to the Mono's list, up to HABITS_MAX. */
export function addHabit(monoId: string, draft: HabitDraft): Promise<Habit> {
  return updateHabits(monoId, (list) => {
    if (list.length >= HABITS_MAX)
      throw new Error(`A Mono can have at most ${HABITS_MAX} habits`);
    const created = newHabit(draft, Date.now());
    return { habits: [...list, created], result: created };
  });
}

/** Claim one currently due habit; another window's claim forces a fresh check. */
export function claimHabit(
  monoId: string,
  habitId: string,
  now: number,
): Promise<Habit | undefined> {
  return updateHabits(monoId, (habits) => {
    const { run } = dueHabits(
      habits.filter((habit) => habit.id === habitId),
      now,
    );
    const claimed = run[0];
    return {
      habits: claimed
        ? habits.map((habit) =>
            habit.id === habitId ? afterRun(habit, now) : habit,
          )
        : habits,
      result: claimed,
    };
  });
}

/**
 * Change habits.json over the version that was read, retrying when the panel
 * or another run saved in between.
 */
export async function updateHabits<T>(
  monoId: string,
  change: (habits: Habit[]) => { habits: Habit[]; result: T },
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const file = await readAgentFile(monoId, "habits.json");
    const { habits, result } = change(parseHabits(file.text));
    try {
      await writeAgentFile(
        monoId,
        "habits.json",
        serializeHabits(habits),
        file.hash,
      );
      return result;
    } catch (error) {
      if (!(error instanceof MonoFileConflict) || attempt >= 2) throw error;
    }
  }
}
