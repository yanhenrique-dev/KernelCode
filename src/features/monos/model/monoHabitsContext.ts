import type { Block } from "../../sessions/model/session";
import { getIntlLocale } from "../../../shared/lib/locale";
import type { MonoLook } from "./mono";
import { monoContext, type MonoFiles } from "./monoFiles";
import {
  QUIET_MARKER,
  type Habit,
  type HabitOutcome,
} from "./monoHabitsTypes";
import { habitRunningSince, habitStarting } from "./monoHabitsExecution";

/** The first message of a habit's hidden run. */
export function habitRunPrompt(
  look: MonoLook,
  files: MonoFiles,
  habit: Habit,
  now: number,
): string {
  const locale = getIntlLocale();
  const lastRun = habit.lastRunAt
    ? ` It last ran ${new Date(habit.lastRunAt).toLocaleString(locale)}${
        habit.lastOutcome === "quiet"
          ? " and found nothing worth telling the user"
          : habit.lastOutcome === "failed"
            ? " and could not finish"
            : ""
      }.`
    : " This is its first run.";
  return `${monoContext(look, files, { soul: true, memory: true })}

<habit_run>
You are running one of your habits on your own; the user did not just message you, and they will not see this run. It is ${new Date(now).toLocaleString(locale)}.${lastRun}

Habit: ${habit.name}
${habit.instructions.trim()}

Do the work now with your tools and the app CLI. Then reply with exactly the message you would send the user in your chat: short, in your own voice, only what they would want to know, with no preamble about running a habit. If there is nothing worth telling them, reply with exactly ${QUIET_MARKER} and nothing else; silence is the right answer more often than not. Save anything worth remembering with the memory actions before you reply.
</habit_run>`;
}

/** What to post, or nothing when the run chose to stay quiet. */
export function habitReport(text: string): string | undefined {
  const trimmed = text.trim();
  if (!trimmed) return undefined;
  if (trimmed.replace(/[`*.\s]/g, "") === QUIET_MARKER) return undefined;
  // A run that narrated before deciding to stay quiet ends on the marker.
  if (trimmed.endsWith(QUIET_MARKER) && trimmed.length < 400) return undefined;
  return trimmed.replace(new RegExp(`\\s*${QUIET_MARKER}\\s*$`), "").trim();
}

/** The habit posts that the Mono's own session has not seen yet. */
export function unseenHabitPosts(blocks: readonly Block[]): Block[] {
  const posts: Block[] = [];
  for (let i = blocks.length - 1; i >= 0; i--) {
    const block = blocks[i];
    if (block.role === "user" && !block.draft && !block.internal) break;
    if (block.monoHabit && block.text.trim()) posts.unshift(block);
  }
  return posts;
}

/** Tells the Mono's session what its habits posted since the user last wrote. */
export function habitPostsContext(posts: readonly Block[]): string {
  if (!posts.length) return "";
  const locale = getIntlLocale();
  const lines = posts.flatMap((post) => {
    const habit = post.monoHabit;
    if (!habit) return [];
    const text = post.text.replace(/\s+/g, " ").trim();
    return [
      `- ${new Date(habit.at).toLocaleString(locale)} · ${habit.name}: ${
        text.length > 600 ? `${text.slice(0, 599)}…` : text
      }`,
    ];
  });
  return `<while_you_were_away>\nYour habits posted these to this chat on their own since the user's last message. The user has seen them; build on them rather than repeating them.\n${lines.join("\n")}\n</while_you_were_away>`;
}

/** A habit's place in today: what it did, is doing, or is about to do. */
export type HabitToday = {
  habit: Habit;
  state: "running" | "starting" | "upcoming" | "done";
  /** When it started, starts, or ran. */
  at: number;
  /** How the run went, for one that already ran today. */
  outcome?: HabitOutcome;
};

function sameDay(a: number, b: number): boolean {
  return new Date(a).toDateString() === new Date(b).toDateString();
}

/**
 * Today at a glance, one row per habit: running or starting first, then the
 * day in order. A habit that ran and will run again today shows what is next;
 * one with nothing today is left out.
 */
export function habitsToday(
  habits: Habit[],
  now: number,
  runningSince: (habitId: string) => number | undefined = habitRunningSince,
): HabitToday[] {
  const items: HabitToday[] = [];
  for (const habit of habits) {
    const since = runningSince(habit.id);
    if (since != null) {
      items.push({ habit, state: "running", at: since });
      continue;
    }
    if (habitStarting(habit, now)) {
      items.push({ habit, state: "starting", at: now });
      continue;
    }
    if (
      habit.enabled &&
      habit.nextRunAt > now &&
      sameDay(habit.nextRunAt, now)
    ) {
      items.push({ habit, state: "upcoming", at: habit.nextRunAt });
      continue;
    }
    const last = habit.runs?.[0];
    const lastAt = last?.at ?? habit.lastRunAt;
    if (lastAt != null && sameDay(lastAt, now))
      items.push({
        habit,
        state: "done",
        at: lastAt,
        ...((last?.outcome ?? habit.lastOutcome)
          ? { outcome: last?.outcome ?? habit.lastOutcome }
          : {}),
      });
  }
  const rank = { running: 0, starting: 1, done: 2, upcoming: 2 } as const;
  return items.sort((a, b) => rank[a.state] - rank[b.state] || a.at - b.at);
}

/** The next run after today, for a day with nothing planned. */
export function nextHabitAfterToday(
  habits: Habit[],
  now: number,
): { habit: Habit; at: number } | undefined {
  let next: { habit: Habit; at: number } | undefined;
  for (const habit of habits)
    if (habit.enabled && (!next || habit.nextRunAt < next.at))
      next = { habit, at: habit.nextRunAt };
  return next && next.at > now ? next : undefined;
}
