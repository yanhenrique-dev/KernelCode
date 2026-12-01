import type {
  ArcadeSprite,
  LogoPickup,
  SpeechBubble,
} from "./gridArcade";
import {
  HEAD_VALUE,
  LOGO_CELLS,
  LOGO_FADE_MS,
  LOGO_LIFE_MS,
  PELLET_VALUE,
  light,
} from "./snakeArcadeConfig";
import {
  bootAlpha,
  speechAlpha,
  type SnakeState,
} from "./snakeArcadeState";

/** The idle snake has no sprites: its body is stamped onto the grid. */
export function snakeSprites(): ArcadeSprite[] {
  return [];
}

/** 0 → 1 over the first paint after mount or resize. */
export function snakeFade(state: SnakeState) {
  return bootAlpha(state);
}

/** The line to float above the head, set going by swallowing a logo. */
export function snakeSpeechBubble(state: SnakeState): SpeechBubble | null {
  const head = state.body[0];
  if (!state.speech || !head) return null;
  return {
    text: state.speech.text,
    x: head.x,
    y: head.y,
    alpha: speechAlpha(state.speech) * bootAlpha(state),
  };
}

/** The logo to paint over the grid, if one is on the board. */
export function snakeLogoPickup(state: SnakeState): LogoPickup | null {
  const logo = state.logo;
  if (!logo) return null;
  const fadeIn = Math.min(1, logo.age / LOGO_FADE_MS);
  const fadeOut = Math.min(1, (LOGO_LIFE_MS - logo.age) / LOGO_FADE_MS);
  return {
    harness: logo.harness,
    x: logo.x,
    y: logo.y,
    cells: LOGO_CELLS,
    alpha: Math.max(0, Math.min(fadeIn, fadeOut)) * bootAlpha(state),
  };
}

export function stampSnake(
  state: SnakeState,
  out: Float32Array,
  stampCols: number,
  stampRows: number,
) {
  for (let i = 0; i < state.body.length; i++) {
    const cell = state.body[i];
    if (!cell) continue;
    const value = i === 0 ? HEAD_VALUE : Math.max(0.42, 0.72 - i * 0.018);
    light(out, stampCols, stampRows, cell.x, cell.y, value);
  }
  light(
    out,
    stampCols,
    stampRows,
    state.pellet.x,
    state.pellet.y,
    PELLET_VALUE,
  );

  const alpha = bootAlpha(state);
  if (alpha >= 0.999) return;
  for (let i = 0; i < out.length; i++) out[i] *= alpha;
}
