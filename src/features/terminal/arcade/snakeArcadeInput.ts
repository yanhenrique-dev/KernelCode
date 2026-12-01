import type { ArcadeMode } from "./gridArcade";
import {
  computePlayRows,
  type SnakeState,
} from "./snakeArcadeState";
import { boot, relayout } from "./snakeArcadeRules";

export function resizeSnake(
  state: SnakeState,
  nextCols: number,
  nextRows: number,
) {
  if (nextCols === state.cols && nextRows === state.rows) return;
  const keepGame = state.player && state.body.length > 0 && state.cols > 0;
  state.cols = nextCols;
  state.rows = nextRows;
  state.playRows = computePlayRows(state);
  if (keepGame) relayout(state);
  else boot(state);
}

/** Hands the heading over to the caller; the idle brain goes quiet. */
export function takeSnakeControl(state: SnakeState) {
  if (state.player) return;
  state.player = true;
  state.playRows = computePlayRows(state);
  boot(state);
}

/** Puts the idle brain back in the seat. */
export function releaseSnakeControl(state: SnakeState) {
  if (!state.player) return;
  state.player = false;
  state.playRows = computePlayRows(state);
  boot(state);
}

/**
 * Queue the next heading. 180s against the current direction are ignored,
 * same as any other snake — you cannot reverse into yourself.
 */
export function steerSnake(state: SnakeState, x: number, y: number) {
  if (!state.player) return;
  if (Math.abs(x) + Math.abs(y) !== 1) return;
  if (x === -state.dir.x && y === -state.dir.y) return;
  state.pending = { x, y };
}

export function setSnakeMode(state: SnakeState, next: ArcadeMode) {
  if (state.mode === next) return;
  state.mode = next;
  // Don't dump a slow-mode remainder as extra steps on a faster tick.
  state.tickAcc = 0;
}
