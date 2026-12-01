import type { HarnessId } from "../../sessions/model/session";
import type { ArcadeMode } from "./gridArcade";

export const BOOT_FADE_MS = 420;

export const TICK_MS = 70;
export const TICK_FAST_MS = 52;
export const FAST_AT_LENGTH = 10;

export const PLAYER_TICK: Record<ArcadeMode, { base: number; fast: number }> = {
  low: { base: 72, fast: 54 },
  mid: { base: 38, fast: 26 },
  hard: { base: 22, fast: 16 },
};

/** How many grid cells across the logo pickup sits. */
export const LOGO_CELLS = 3;

export const LOGO_FADE_MS = 500;
export const LOGO_LIFE_MS = 12_000;
export const LOGO_GAP_MIN_MS = 4_200;
export const LOGO_GAP_MAX_MS = 10_500;
export const LOGO_GROWTH = 5;

export const SPEECH_FADE_MS = 260;
/** How long the line stays up after the snake takes a logo. */
export const SPEECH_HOLD_MS = 2_200;

/** What the snake pipes up with once it has swallowed a logo. */
export const CHATTER = [
  "HELLO THERE!",
  "GENERAL KENOBI",
  "NOM NOM NOM",
  "MINE!",
  "DIBS",
  "SNACK TIME",
  "IS THIS EDIBLE?",
  "OOH, SHINY",
  "FREE REAL ESTATE",
  "ACQUIRING TARGET",
  "BRB, EATING",
  "404: FOOD FOUND",
  "SSSSSSS",
  "TASTES LIKE TABS",
  "NEEDS MORE SALT",
  "NO TRADEMARKS HARMED",
  "SHIP IT",
  "YOINK",
  "RESOLVING DEPENDENCY",
  "CACHE MISS, SNACK HIT",
];

/**
 * How far the snake can realistically travel before a logo times out. Its
 * steering is greedy, not optimal, so this budgets well under the straight-line
 * distance — on a wide monitor a logo parked at the far edge would just expire.
 */
export const LOGO_REACH = Math.floor((LOGO_LIFE_MS * 0.7) / TICK_MS);

export const PELLET_VALUE = 1;
export const HEAD_VALUE = 0.9;

/** How far ahead of a fresh player snake the first pellet sits. */
export const PLAYER_PELLET_AHEAD = 8;

export type Cell = { x: number; y: number };

export type Logo = {
  harness: HarnessId;
  x: number;
  y: number;
  age: number;
};

export type Speech = { text: string; age: number };

export function wrap(value: number, max: number) {
  if (max <= 0) return 0;
  return ((value % max) + max) % max;
}

export function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

export function light(
  out: Float32Array,
  cols: number,
  rows: number,
  x: number,
  y: number,
  value: number,
) {
  if (x < 0 || y < 0 || x >= cols || y >= rows) return;
  const index = y * cols + x;
  if ((out[index] ?? 0) < value) out[index] = value;
}

export function cellKey(x: number, y: number) {
  return `${x},${y}`;
}
