/**
 * Public entry point for a Mono's habits: what it does on a schedule, how a
 * run is claimed and remembered, and what its chat sees of it. The shapes,
 * scheduling, storage, execution state and chat context live in focused
 * modules beside this file; this facade preserves the import path callers
 * already use.
 */
export type {
  Habit,
  HabitDraft,
  HabitOutcome,
  HabitRun,
  HabitSchedule,
} from "./monoHabitsTypes";

export {
  HABIT_APPROVAL_WAIT_MS,
  HABIT_RUNS_KEPT,
  HABIT_RUN_TIMEOUT_MS,
  HABITS_MAX,
  MISSED_RUN_GRACE_MS,
  QUIET_MARKER,
} from "./monoHabitsTypes";

export {
  habitSchedule,
  habitScheduleLabel,
  newHabit,
  nextHabitRunAt,
} from "./monoHabitsSchedule";

export {
  addHabit,
  claimHabit,
  loadHabits,
  parseHabits,
  serializeHabits,
  updateHabits,
} from "./monoHabitsStorage";

export {
  afterRun,
  checkHabitsNow,
  clearHabitRun,
  dueHabits,
  dropRelays,
  habitRunLaunches,
  habitRunMono,
  habitRunningSince,
  habitStarting,
  isHabitRun,
  isRelayed,
  markHabitRun,
  noteHabitRunLaunch,
  relayApproval,
  setHabitRunning,
  subscribeCheckHabitsNow,
  subscribeHabitsRunning,
  takeRelayedApproval,
  type ApprovalRelay,
} from "./monoHabitsExecution";

export {
  habitPostsContext,
  habitReport,
  habitRunPrompt,
  habitsToday,
  nextHabitAfterToday,
  unseenHabitPosts,
  type HabitToday,
} from "./monoHabitsContext";
