import type { GridArcade } from "./gridArcade";
import {
  releaseSnakeControl,
  resizeSnake,
  setSnakeMode,
  steerSnake,
  takeSnakeControl,
} from "./snakeArcadeInput";
import { stepSnake } from "./snakeArcadeLoop";
import {
  snakeFade,
  snakeLogoPickup,
  snakeSpeechBubble,
  snakeSprites,
  stampSnake,
} from "./snakeArcadeRender";
import { createSnakeState } from "./snakeArcadeState";

export { LOGO_CELLS } from "./snakeArcadeConfig";

/**
 * The idle snake: greedy, always hungry, and happy to take the wheel. State
 * and rules live in `snakeArcadeRules`, timers in `snakeArcadeLoop`, drawing in
 * `snakeArcadeRender`, and the keyboard interface in `snakeArcadeInput`.
 */
export function createSnakeArcade(): GridArcade {
  const state = createSnakeState();

  return {
    resize(nextCols, nextRows) {
      resizeSnake(state, nextCols, nextRows);
    },
    takeControl() {
      takeSnakeControl(state);
    },
    releaseControl() {
      releaseSnakeControl(state);
    },
    steer(x, y) {
      steerSnake(state, x, y);
    },
    setMode(next) {
      setSnakeMode(state, next);
    },
    mode() {
      return state.mode;
    },
    controlled() {
      return state.player;
    },
    score() {
      return state.score;
    },
    lives() {
      return 0;
    },
    gameOver() {
      return false;
    },
    step(dt) {
      stepSnake(state, dt);
    },
    speechBubble() {
      return snakeSpeechBubble(state);
    },
    logoPickup() {
      return snakeLogoPickup(state);
    },
    sprites() {
      return snakeSprites();
    },
    fade() {
      return snakeFade(state);
    },
    stamp(out, stampCols, stampRows) {
      stampSnake(state, out, stampCols, stampRows);
    },
  };
}
