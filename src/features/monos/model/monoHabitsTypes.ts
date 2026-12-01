import type { AutomationScheduleKind } from "../../automations/model/automations";

/**
 * The shapes a habit is stored and passed around in: its schedule, its runs
 * and the limits that keep both small. The behavior around them lives in
 * `monoHabitsSchedule`, `monoHabitsStorage`, `monoHabitsExecution` and
 * `monoHabitsContext`.
 */
export type HabitSchedule = {
  scheduleKind: AutomationScheduleKind;
  /** Minute past the hour, for hourly habits. */
  minute: number;
  /** "HH:MM", local time. */
  time: string;
  /** 0 is Sunday, for weekly habits. */
  dayOfWeek: number;
};

export type Habit = {
  id: string;
  name: string;
  /** What to do and when it is worth telling the user. */
  instructions: string;
  schedule: HabitSchedule;
  enabled: boolean;
  createdAt: number;
  nextRunAt: number;
  lastRunAt?: number;
  /** "posted" told the user something; "quiet" found nothing worth saying. */
  lastOutcome?: "posted" | "quiet" | "failed";
  lastError?: string;
  /** Recent runs, newest first. The runs' sessions are not kept. */
  runs?: HabitRun[];
  /** Run once as soon as possible, paused or not, leaving the schedule alone. */
  runRequested?: boolean;
  /** The suggestion card in the chat it was started from. */
  fromCard?: string;
};

export type HabitOutcome = "posted" | "quiet" | "failed";

/** One run as the habit remembers it: when, how long, and what came of it. */
export type HabitRun = {
  at: number;
  durationMs: number;
  outcome: HabitOutcome;
  /** What it told the user, when it did. */
  report?: string;
  error?: string;
};

/** What it takes to start a habit, from the CLI or the panel. */
export type HabitDraft = Pick<Habit, "name" | "instructions" | "schedule">;

/** Runs kept per habit. */
export const HABIT_RUNS_KEPT = 20;

/** A run's whole reply when it has nothing worth telling the user. */
export const QUIET_MARKER = "NOTHING_TO_REPORT";
/** A run that was due longer ago than this is skipped, not caught up. */
export const MISSED_RUN_GRACE_MS = 2 * 60 * 60 * 1000;
/** Allow one hour of work per run; time waiting on the user is not counted. */
export const HABIT_RUN_TIMEOUT_MS = 60 * 60 * 1000;
/** An approval the user has not answered in this long is turned down. */
export const HABIT_APPROVAL_WAIT_MS = 12 * 60 * 60 * 1000;
export const HABITS_MAX = 20;
