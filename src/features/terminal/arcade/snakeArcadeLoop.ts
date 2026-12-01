import {
  FAST_AT_LENGTH,
  LOGO_LIFE_MS,
  SPEECH_FADE_MS,
  SPEECH_HOLD_MS,
  TICK_FAST_MS,
  TICK_MS,
} from "./snakeArcadeConfig";
import {
  clearLogo,
  nextLogoDelay,
  playerTick,
  type SnakeState,
} from "./snakeArcadeState";
import { advance, spawnLogo } from "./snakeArcadeRules";

export function stepSnake(state: SnakeState, dt: number) {
  if (!state.cols || !state.playRows) return;
  state.booted += dt;

  if (state.speech) {
    state.speech.age += dt;
    if (state.speech.age >= SPEECH_HOLD_MS + SPEECH_FADE_MS) {
      state.speech = null;
    }
  }

  if (state.logo) {
    state.logo.age += dt;
    if (state.logo.age >= LOGO_LIFE_MS) clearLogo(state);
  } else {
    state.logoTimer -= dt;
    if (state.logoTimer <= 0) {
      spawnLogo(state);
      // If nowhere suitable turned up, wait out another gap rather than
      // re-running the search on every frame.
      if (!state.logo) state.logoTimer = nextLogoDelay();
    }
  }

  state.tickAcc += dt;
  const tick = state.player
    ? playerTick(state)
    : state.body.length > FAST_AT_LENGTH
      ? TICK_FAST_MS
      : TICK_MS;
  while (state.tickAcc >= tick) {
    state.tickAcc -= tick;
    advance(state);
  }
}
