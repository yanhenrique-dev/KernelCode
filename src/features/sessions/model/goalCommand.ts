/** The server owns the command; the composer only prepares its text. */
import type { BuiltinSkill } from "../../skills/model/skills";
import { builtinCommand } from "./commandSpec";

export const GOAL_COMMAND_NAME = "goal";

/** State controls the goal card runs as native commands, not prompts. */
export type GoalAction = "pause" | "resume" | "clear";

/** Fallback row until the OpenCode command catalog reports its own goal. */
export const GOAL_COMMAND: BuiltinSkill = builtinCommand(
  GOAL_COMMAND_NAME,
  "Keep working until an objective is met.",
);

/**
 * Prepares the text for a `/goal` action. An objective keeps whatever is
 * already typed after the command, so an existing sentence becomes the goal.
 * A subcommand drops the current goal line, because "pause" mixed with a goal
 * of its own would be nonsense.
 */
export function withGoalCommand(value: string, arg: string): string {
  const goalLine = /^\s*\/goal(?:[^\n]*)(\n?)/.exec(value);
  if (arg) {
    const rest = goalLine ? value.slice(goalLine[0].length) : value;
    return `/goal ${arg} ${rest}`;
  }
  const rest = goalLine
    ? value.slice(goalLine[0].length - goalLine[1].length)
    : value;
  return `/goal ${rest}`;
}

/** Whether the text already begins with a `/goal` command. */
export function hasGoalCommand(value: string): boolean {
  return /^\s*\/goal(?=\s|$)/.test(value);
}

/** Drops a leading `/goal` line, keeping anything typed after it. */
export function withoutGoalCommand(value: string): string {
  return value.replace(/^\s*\/goal(?:[^\n]*)(\n?)/, "");
}
