import type { ArcadeMode } from "./gridArcade";
import {
  BOOT_FADE_MS,
  CHATTER,
  FAST_AT_LENGTH,
  LOGO_CELLS,
  LOGO_GAP_MAX_MS,
  LOGO_GAP_MIN_MS,
  PLAYER_TICK,
  SPEECH_FADE_MS,
  SPEECH_HOLD_MS,
  cellKey,
  clamp,
  type Cell,
  type Logo,
  type Speech,
} from "./snakeArcadeConfig";

export type SnakeState = {
  cols: number;
  rows: number;
  playRows: number;
  body: Cell[];
  dir: Cell;
  pending: Cell | null;
  grow: number;
  pellet: Cell;
  occupied: Set<string>;
  logo: Logo | null;
  logoTimer: number;
  speech: Speech | null;
  lastChatter: number;
  tickAcc: number;
  booted: number;
  player: boolean;
  score: number;
  mode: ArcadeMode;
};

export function createSnakeState(): SnakeState {
  return {
    cols: 0,
    rows: 0,
    playRows: 0,
    body: [],
    dir: { x: 1, y: 0 },
    pending: null,
    grow: 0,
    pellet: { x: 0, y: 0 },
    occupied: new Set<string>(),
    logo: null,
    logoTimer: 0,
    speech: null,
    lastChatter: -1,
    tickAcc: 0,
    booted: 0,
    player: false,
    score: 0,
    mode: "mid",
  };
}

export function computePlayRows(state: SnakeState) {
  return state.player
    ? Math.max(8, state.rows)
    : Math.max(8, Math.floor(state.rows * 0.62));
}

export function syncOccupied(state: SnakeState) {
  state.occupied.clear();
  for (const cell of state.body)
    state.occupied.add(cellKey(cell.x, cell.y));
}

export function maxLength(state: SnakeState) {
  return clamp(Math.floor(state.cols * 0.4), 16, 80);
}

export function nextLogoDelay() {
  return LOGO_GAP_MIN_MS + Math.random() * (LOGO_GAP_MAX_MS - LOGO_GAP_MIN_MS);
}

/** Never the same line twice running. */
export function nextChatter(state: SnakeState) {
  let index = state.lastChatter;
  while (index === state.lastChatter && CHATTER.length > 1) {
    index = Math.floor(Math.random() * CHATTER.length);
  }
  state.lastChatter = index;
  return CHATTER[index] ?? CHATTER[0]!;
}

export function clearLogo(state: SnakeState) {
  state.logo = null;
  state.logoTimer = nextLogoDelay();
}

export function speechAlpha(speech: Speech) {
  const fadeIn = Math.min(1, speech.age / SPEECH_FADE_MS);
  const fadeOut = Math.max(
    0,
    1 - (speech.age - SPEECH_HOLD_MS) / SPEECH_FADE_MS,
  );
  return Math.min(fadeIn, fadeOut);
}

/** True when (x, y) falls inside the logo's footprint. */
export function onLogo(state: SnakeState, x: number, y: number) {
  const logo = state.logo;
  return (
    !!logo &&
    x >= logo.x &&
    x < logo.x + LOGO_CELLS &&
    y >= logo.y &&
    y < logo.y + LOGO_CELLS
  );
}

export function playerTick(state: SnakeState) {
  const speeds = PLAYER_TICK[state.mode];
  return state.body.length > FAST_AT_LENGTH ? speeds.fast : speeds.base;
}

/** 0 while fading in, ramping to 1 — keeps resizes from popping. */
export function bootAlpha(state: SnakeState) {
  return Math.min(1, state.booted / BOOT_FADE_MS);
}
