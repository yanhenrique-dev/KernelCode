import type { MonoSpawnedSession } from "../../sessions/model/session";
import {
  HABIT_RUNS_KEPT,
  MISSED_RUN_GRACE_MS,
  type Habit,
  type HabitOutcome,
  type HabitRun,
} from "./monoHabitsTypes";
import { nextHabitRunAt } from "./monoHabitsSchedule";

/** A run's report is kept to this many characters in its history. */
const REPORT_KEPT_CHARS = 4_000;

/**
 * Habits to run now. One that came due while the app was closed or the
 * computer asleep runs once if it is recent; older ones just move on to
 * their next time, so waking the laptop does not set off a burst.
 */
export function dueHabits(
  habits: Habit[],
  now: number,
): { run: Habit[]; skipped: Habit[] } {
  const run: Habit[] = [];
  const skipped: Habit[] = [];
  for (const habit of habits) {
    // One run of a habit at a time; it comes due again once this one ends.
    if (active.has(habit.id)) continue;
    if (habit.runRequested) {
      run.push(habit);
      continue;
    }
    if (!habit.enabled || habit.nextRunAt > now) continue;
    (now - habit.nextRunAt <= MISSED_RUN_GRACE_MS ? run : skipped).push(habit);
  }
  return { run, skipped };
}

/** The habit as it stands after a run, or a skip, at `now`. */
export function afterRun(
  habit: Habit,
  now: number,
  outcome?: {
    kind: HabitOutcome;
    error?: string;
    report?: string;
    startedAt?: number;
  },
): Habit {
  const { runRequested, ...scheduled } = habit;
  const next: Habit = {
    ...scheduled,
    // A requested run leaves the schedule where it was.
    nextRunAt:
      runRequested && habit.nextRunAt > now
        ? habit.nextRunAt
        : nextHabitRunAt(habit.schedule, now),
  };
  if (!outcome) return next;
  const { lastError: _previous, ...rest } = next;
  const run: HabitRun = {
    at: outcome.startedAt ?? now,
    durationMs: Math.max(0, now - (outcome.startedAt ?? now)),
    outcome: outcome.kind,
    ...(outcome.report
      ? { report: outcome.report.slice(0, REPORT_KEPT_CHARS) }
      : {}),
    ...(outcome.error ? { error: outcome.error } : {}),
  };
  return {
    ...rest,
    lastRunAt: now,
    lastOutcome: outcome.kind,
    ...(outcome.error ? { lastError: outcome.error } : {}),
    runs: [run, ...(habit.runs ?? [])].slice(0, HABIT_RUNS_KEPT),
  };
}

/** Habits running right now, by id, with when each started. */
const active = new Map<string, number>();
const ACTIVE_CHANGED = "kernelcode:mono-habits-active";

export function setHabitRunning(habitId: string, startedAt?: number): void {
  if (startedAt == null) active.delete(habitId);
  else active.set(habitId, startedAt);
  window.dispatchEvent(new CustomEvent(ACTIVE_CHANGED));
}

export function habitRunningSince(habitId: string): number | undefined {
  return active.get(habitId);
}

const CHECK_NOW = "kernelcode:mono-habits-check-now";

/** Ask the scheduler to look for due habits now rather than at its next minute. */
export function checkHabitsNow(): void {
  window.dispatchEvent(new CustomEvent(CHECK_NOW));
}

export function subscribeCheckHabitsNow(onCheck: () => void): () => void {
  window.addEventListener(CHECK_NOW, onCheck);
  return () => window.removeEventListener(CHECK_NOW, onCheck);
}

/** Due and waiting for the scheduler to pick it up: Run now, or a missed minute. */
export function habitStarting(habit: Habit, now = Date.now()): boolean {
  return !!habit.runRequested || (habit.enabled && habit.nextRunAt <= now);
}

export function subscribeHabitsRunning(onChange: () => void): () => void {
  window.addEventListener(ACTIVE_CHANGED, onChange);
  return () => window.removeEventListener(ACTIVE_CHANGED, onChange);
}

/**
 * Habit runs in flight, to the Mono each belongs to. Their sessions are
 * ephemeral, so this is all there is.
 */
const runs = new Map<string, string>();

/**
 * Sessions a habit run started, to go on its report in the Mono's chat. The
 * run itself is thrown away, and without this they would be listed nowhere.
 */
const launches = new Map<string, MonoSpawnedSession[]>();

export function markHabitRun(sessionId: string, monoId: string): void {
  runs.set(sessionId, monoId);
}

export function isHabitRun(sessionId: string): boolean {
  return runs.has(sessionId);
}

/** The Mono a habit run works for. */
export function habitRunMono(sessionId: string): string | undefined {
  return runs.get(sessionId);
}

export function clearHabitRun(sessionId: string): void {
  runs.delete(sessionId);
  launches.delete(sessionId);
}

export function noteHabitRunLaunch(
  sessionId: string,
  launched: MonoSpawnedSession,
): void {
  if (!runs.has(sessionId)) return;
  const known = launches.get(sessionId) ?? [];
  if (known.some((entry) => entry.sessionId === launched.sessionId)) return;
  launches.set(sessionId, [...known, launched]);
}

export function habitRunLaunches(sessionId: string): MonoSpawnedSession[] {
  return launches.get(sessionId) ?? [];
}

/**
 * An approval a hidden run asked for, put to the user in the Mono's chat
 * under an id of its own: the run's request ids would collide with the
 * Mono's. In memory only; a relay outlives neither its run nor the app.
 */
export type ApprovalRelay = {
  monoId: string;
  runId: string;
  requestId: number;
  blockId: string;
};

const relays = new Map<number, ApprovalRelay>();
let nextRelayId = 1_000_000_000;

export function relayApproval(relay: ApprovalRelay): number {
  const id = nextRelayId++;
  relays.set(id, relay);
  return id;
}

/** The relay behind a request in the Mono's chat, removed once answered. */
export function takeRelayedApproval(
  monoId: string,
  requestId: number,
): ApprovalRelay | undefined {
  const relay = relays.get(requestId);
  if (!relay || relay.monoId !== monoId) return undefined;
  relays.delete(requestId);
  return relay;
}

/** Whether a run's request has already been put to the user. */
export function isRelayed(runId: string, requestId: number): boolean {
  for (const relay of relays.values())
    if (relay.runId === runId && relay.requestId === requestId) return true;
  return false;
}

/** Relays still open when their run ended, to withdraw from the chat. */
export function dropRelays(runId: string): ApprovalRelay[] {
  const dropped: ApprovalRelay[] = [];
  for (const [id, relay] of relays)
    if (relay.runId === runId) {
      relays.delete(id);
      dropped.push(relay);
    }
  return dropped;
}
