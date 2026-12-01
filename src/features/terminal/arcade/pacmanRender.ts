/**
 * Painting the board: the fade-in, sprites, chatter, logo, and the stamped
 * maze. Nothing here changes the game; it only turns a `PacmanState` into the
 * shapes the idle surface draws.
 */
import type { ArcadeSprite, LogoPickup, SpeechBubble } from "./gridArcade";
import {
  BLINK_MS,
  BOOT_FADE_MS,
  DEATH_MS,
  ENERGIZER_VALUE,
  FLASH_PERIOD_MS,
  FRIGHT_FLASH_MS,
  IDLE_DEATH_MS,
  LOGO_FADE_MS,
  LOGO_LIFE_MS,
  PELLET_VALUE,
  SPEECH_FADE_MS,
  SPEECH_HOLD_MS,
  WALL_VALUE,
  atX,
  atY,
  cellX,
  cellY,
  clamp,
  type PacmanState,
  type Speaker,
  type Speech,
} from "./pacmanConfig";

/** 0 while fading in, ramping to 1 — keeps resizes from popping. */
export function bootAlpha(state: PacmanState) {
  return Math.min(1, state.booted / BOOT_FADE_MS);
}

function speechAlpha(state: Speech) {
  const fadeIn = Math.min(1, state.age / SPEECH_FADE_MS);
  const fadeOut = Math.max(
    0,
    1 - (state.age - SPEECH_HOLD_MS) / SPEECH_FADE_MS,
  );
  return Math.min(fadeIn, fadeOut);
}

function speakerCell(state: PacmanState, from: Speaker) {
  const m = from.kind === "pac" ? state.pac : state.ghosts[from.index];
  if (!m) return { x: 0, y: 0 };
  return {
    x: Math.round(cellX(state, atX(m)) + (state.tile - 1) / 2),
    y: Math.round(cellY(state, atY(m)) + (state.tile - 1) / 2),
  };
}

/** The line to float over whoever said it. */
export function speechBubble(state: PacmanState): SpeechBubble | null {
  if (!state.speech || !state.maze) return null;
  const cell = speakerCell(state, state.speech.from);
  return {
    text: state.speech.text,
    x: cell.x,
    y: cell.y,
    alpha: speechAlpha(state.speech) * bootAlpha(state),
  };
}

/** The logo to paint over the grid, if one is on the board. */
export function logoPickup(state: PacmanState): LogoPickup | null {
  const logo = state.logo;
  if (!logo || !state.maze) return null;
  const fadeIn = Math.min(1, logo.age / LOGO_FADE_MS);
  const fadeOut = Math.min(1, (LOGO_LIFE_MS - logo.age) / LOGO_FADE_MS);
  const cells = Math.max(3, state.tile);
  return {
    harness: logo.harness,
    x: cellX(state, logo.tx) + (state.tile - cells) / 2,
    y: cellY(state, logo.ty) + (state.tile - cells) / 2,
    cells,
    alpha: Math.max(0, Math.min(fadeIn, fadeOut)) * bootAlpha(state),
  };
}

/** Pac-man and the mascots, ready to draw. */
export function sprites(state: PacmanState): ArcadeSprite[] {
  if (!state.maze) return [];
  const alpha = bootAlpha(state);
  const out: ArcadeSprite[] = [];

  const dying = state.status === "dying";
  const mouth = dying
    ? clamp(
        1 - state.statusLeft / (state.player ? DEATH_MS : IDLE_DEATH_MS),
        0,
        1,
      )
    : state.status === "over"
      ? 1
      : 0.32 * Math.abs(Math.sin(state.chew * Math.PI));
  out.push({
    kind: "pacman",
    cx: cellX(state, atX(state.pac)) + (state.tile - 1) / 2,
    cy: cellY(state, atY(state.pac)) + (state.tile - 1) / 2,
    size: state.tile,
    dx: state.pac.dx || 1,
    dy: state.pac.dy,
    alpha,
    mouth,
  });

  if (state.status === "over") return out;

  const flashing =
    state.frightLeft > 0 &&
    state.frightLeft < FRIGHT_FLASH_MS &&
    Math.floor(state.frightLeft / FLASH_PERIOD_MS) % 2 === 0;
  for (const ghost of state.ghosts) {
    if (ghost.state === "pen" && ghost.releaseIn > 0) continue;
    const frightened = ghost.state === "fright";
    out.push({
      kind: "ghost",
      cx: cellX(state, atX(ghost)) + (state.tile - 1) / 2,
      cy: cellY(state, atY(ghost)) + (state.tile - 1) / 2,
      size: state.tile,
      dx: ghost.dx,
      dy: ghost.dy,
      alpha: alpha * (frightened && !flashing ? 0.4 : dying ? 0.5 : 1),
      mouth: 0,
      mascot: ghost.mascot,
      frame: ghost.steps % 2 === 0 ? "rest" : "talk",
      eyes: ghost.state === "eyes",
    });
  }
  return out;
}

export function stamp(
  state: PacmanState,
  out: Float32Array,
  stampCols: number,
  stampRows: number,
) {
  const m = state.maze;
  if (!m) return;
  const alpha = bootAlpha(state);
  const dim = state.status === "over" ? 0.35 : 1;

  const light = (x: number, y: number, value: number) => {
    if (x < 0 || y < 0 || x >= stampCols || y >= stampRows) return;
    const index = y * stampCols + x;
    if ((out[index] ?? 0) < value) out[index] = value;
  };

  const pelletOffset = Math.floor((state.tile - 1) / 2);
  for (let ty = 0; ty < m.rows; ty++) {
    for (let tx = 0; tx < m.cols; tx++) {
      const at = ty * m.cols + tx;
      const px = cellX(state, tx);
      const py = cellY(state, ty);
      if (m.wall[at] === 1) {
        for (let dy = 0; dy < state.tile; dy++) {
          for (let dx = 0; dx < state.tile; dx++) {
            light(px + dx, py + dy, WALL_VALUE * dim);
          }
        }
        continue;
      }
      const pellet = state.pellets[at];
      if (!pellet) continue;
      if (pellet === 2) {
        const span = Math.max(2, state.tile - 1);
        const pulse =
          0.72 + 0.28 * Math.sin((state.blink / BLINK_MS) * Math.PI * 2);
        for (let dy = 0; dy < span; dy++) {
          for (let dx = 0; dx < span; dx++) {
            light(px + dx, py + dy, ENERGIZER_VALUE * pulse * dim);
          }
        }
      } else {
        light(px + pelletOffset, py + pelletOffset, PELLET_VALUE * dim);
      }
    }
  }

  if (alpha >= 0.999) return;
  for (let i = 0; i < out.length; i++) out[i] *= alpha;
}
