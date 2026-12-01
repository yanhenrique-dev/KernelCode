/**
 * Pac-man's tuning constants, shared types, the state a board carries, and the
 * small pure helpers every board needs.
 *
 * Keeping them in one module lets the maze, the rules, the mascot brains, and
 * the renderer agree on the same names without importing one another.
 */
import type { HarnessId } from "../../sessions/model/session";
import type { ArcadeMode } from "./gridArcade";

export const BOOT_FADE_MS = 420;

/** Cells to a maze tile. The idle band gets a finer maze than a real game. */
export const IDLE_TILE = 3;
export const PLAYER_TILE = 4;

/** Smallest maze worth running; below this the surface stays a plain grid. */
export const MIN_TILE_COLS = 7;
export const MIN_TILE_ROWS = 5;

/** ms per tile at a player-sized tile — scaled down with the tile below. */
export const MODE_TICK: Record<ArcadeMode, number> = {
  low: 250,
  mid: 185,
  hard: 135,
};
export const IDLE_TICK = 240;

/** Mascot pace as a fraction of pac-man's. Eyes race back to the pen. */
export const GHOST_SPEED = 0.92;
export const FRIGHT_SPEED = 0.55;
export const EYES_SPEED = 2.4;

export const FRIGHT_MS = 7000;
/** Tail end of a fright, where the mascots blink to warn they're coming back. */
export const FRIGHT_FLASH_MS = 2200;
export const FLASH_PERIOD_MS = 260;

export const SCATTER_MS = 7000;
export const CHASE_MS = 20000;

export const DEATH_MS = 1500;
/** The idle board sits behind a pane, so it doesn't dwell on a loss. */
export const IDLE_DEATH_MS = 900;
export const OVER_MS = 2600;
export const CLEAR_MS = 1200;
export const START_LIVES = 3;

export const PELLET_SCORE = 10;
export const ENERGIZER_SCORE = 50;
export const FRUIT_SCORE = 200;
export const GHOST_SCORES = [200, 400, 800, 1600];

/**
 * What the idle brain goes out of its way for, against a pellet's 1. A logo is
 * only up for so long, so it outranks the pellet underfoot outright — that
 * detour is the whole point of putting one on the board.
 */
export const LOGO_WEIGHT = 60;
export const EDIBLE_WEIGHT = 40;
export const ENERGIZER_WEIGHT = 2;

export const GHOST_COUNT = 4;
/** Staggered starts, so all four don't pour out of the pen at once. */
export const GHOST_RELEASE_MS = [0, 1600, 3600, 6000];

export const WALL_VALUE = 0.26;
export const PELLET_VALUE = 0.78;
export const ENERGIZER_VALUE = 1;
/** Energizers breathe, so they read as more than a fat pellet. */
export const BLINK_MS = 900;

export const LOGO_FADE_MS = 500;
export const LOGO_LIFE_MS = 12000;
export const LOGO_GAP_MIN_MS = 4200;
export const LOGO_GAP_MAX_MS = 10500;

export const SPEECH_FADE_MS = 260;
/** How long a line stays up after whoever said it opened their mouth. */
export const SPEECH_HOLD_MS = 2200;

/** What pac-man pipes up with once a provider logo goes down. */
export const FRUIT_CHATTER = [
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
  "TASTES LIKE TABS",
  "NEEDS MORE SALT",
  "NO TRADEMARKS HARMED",
  "SHIP IT",
  "YOINK",
  "RESOLVING DEPENDENCY",
  "CACHE MISS, SNACK HIT",
];

/** Pac-man, having turned the tables on a mascot. */
export const CHOMP_CHATTER = [
  "GOTCHA",
  "SORRY, LITTLE GUY",
  "REVERSE UNO",
  "WHO'S CHASING NOW",
  "RESPAWN LATER",
  "TASTES LIKE PIXELS",
  "THAT'S ONE",
];

/** The mascot that just caught him. */
export const CAUGHT_CHATTER = [
  "TAG, YOU'RE IT",
  "OUR TURN",
  "SNACK ACQUIRED",
  "MERGE CONFLICT",
  "SKILL ISSUE",
  "GOT ONE",
  "NOM",
];

export const DIRS = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
] as const;

export type Maze = {
  cols: number;
  rows: number;
  /** 1 wall, 0 corridor. */
  wall: Uint8Array;
};

export type Mover = {
  tx: number;
  ty: number;
  dx: number;
  dy: number;
  /** 0 → 1 across the step from this tile to the next. */
  progress: number;
};

export type Ghost = Mover & {
  mascot: string;
  kind: number;
  state: "pen" | "hunt" | "fright" | "eyes";
  releaseIn: number;
  scatter: { x: number; y: number };
  /** Tiles walked, for the two-frame shuffle. */
  steps: number;
};

export type Speaker = { kind: "pac" } | { kind: "ghost"; index: number };

export type Speech = { text: string; age: number; from: Speaker };

export type Logo = { harness: HarnessId; tx: number; ty: number; age: number };

export type GhostPhase = "scatter" | "chase";
export type PacmanStatus = "run" | "dying" | "clear" | "over";

/** Every mutable value a board owns, held together so modules can share it. */
export type PacmanState = {
  cols: number;
  rows: number;
  tile: number;
  /** Cell offset of the maze's top-left corner, keeping it centred. */
  originX: number;
  originY: number;

  maze: Maze | null;
  /** 0 empty, 1 pellet, 2 energizer, one entry per maze tile. */
  pellets: Uint8Array;
  pelletsLeft: number;

  pac: Mover;
  pacHome: { x: number; y: number };
  pending: { x: number; y: number } | null;
  chew: number;

  ghosts: Ghost[];
  pen: { x: number; y: number };
  ghostPhase: GhostPhase;
  phaseLeft: number;
  frightLeft: number;
  eatenStreak: number;

  status: PacmanStatus;
  statusLeft: number;

  logo: Logo | null;
  logoTimer: number;
  speech: Speech | null;
  lastLine: string;

  booted: number;
  blink: number;
  player: boolean;
  score: number;
  lives: number;
  mode: ArcadeMode;
};

export function createPacmanState(): PacmanState {
  return {
    cols: 0,
    rows: 0,
    tile: IDLE_TILE,
    originX: 0,
    originY: 0,
    maze: null,
    pellets: new Uint8Array(0),
    pelletsLeft: 0,
    pac: { tx: 0, ty: 0, dx: 0, dy: 0, progress: 0 },
    pacHome: { x: 0, y: 0 },
    pending: null,
    chew: 0,
    ghosts: [],
    pen: { x: 0, y: 0 },
    ghostPhase: "scatter",
    phaseLeft: SCATTER_MS,
    frightLeft: 0,
    eatenStreak: 0,
    status: "run",
    statusLeft: 0,
    logo: null,
    logoTimer: 0,
    speech: null,
    lastLine: "",
    booted: 0,
    blink: 0,
    player: false,
    score: 0,
    lives: START_LIVES,
    mode: "mid",
  };
}

export function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

export function pick<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)]!;
}

export function shuffled<T>(items: readonly T[]): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** Where a mover actually is, in fractional tiles. */
export function atX(m: Mover) {
  return m.tx + m.dx * m.progress;
}

export function atY(m: Mover) {
  return m.ty + m.dy * m.progress;
}

export function cellX(state: PacmanState, tx: number) {
  return state.originX + tx * state.tile;
}

export function cellY(state: PacmanState, ty: number) {
  return state.originY + ty * state.tile;
}

/** ms per tile for pac-man right now, scaled with the tile size. */
export function pacTick(state: PacmanState) {
  return (
    (state.player ? MODE_TICK[state.mode] : IDLE_TICK) *
    (state.tile / PLAYER_TILE)
  );
}

export function nextLogoDelay() {
  return LOGO_GAP_MIN_MS + Math.random() * (LOGO_GAP_MAX_MS - LOGO_GAP_MIN_MS);
}
