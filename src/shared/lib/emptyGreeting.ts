import type { LocaleKey } from "./localeStrings";

/** Number of rotating prompts on the empty-session screen. */
export const EMPTY_GREETING_COUNT = 6;

export function pickEmptyGreetingIndex(rng: () => number = Math.random): number {
  const raw = Math.floor(rng() * EMPTY_GREETING_COUNT);
  return Math.min(Math.max(raw, 0), EMPTY_GREETING_COUNT - 1);
}

export function emptyGreetingKey(
  index: number,
  project: string | null,
): LocaleKey {
  const slot =
    Math.min(Math.max(Math.floor(index), 0), EMPTY_GREETING_COUNT - 1) + 1;
  return (project
    ? `session.empty.greeting.${slot}`
    : `session.empty.greeting.${slot}.generic`) as LocaleKey;
}
