import { HARNESSES } from "../../sessions/model/session";
import {
  LOGO_CELLS,
  LOGO_GROWTH,
  LOGO_REACH,
  PLAYER_PELLET_AHEAD,
  cellKey,
  clamp,
  wrap,
  type Cell,
} from "./snakeArcadeConfig";
import {
  clearLogo,
  maxLength,
  nextChatter,
  nextLogoDelay,
  onLogo,
  syncOccupied,
  type SnakeState,
} from "./snakeArcadeState";

export function placePellet(state: SnakeState) {
  for (let attempt = 0; attempt < 60; attempt++) {
    const x = Math.floor(Math.random() * state.cols);
    const y = Math.floor(Math.random() * state.playRows);
    if (state.occupied.has(cellKey(x, y)) || onLogo(state, x, y)) continue;
    state.pellet = { x, y };
    return;
  }
}

export function spawnSnake(state: SnakeState) {
  const y = Math.max(1, Math.floor(state.playRows / 2));
  const x = Math.max(2, Math.floor(state.cols / 4));
  state.body = [
    { x, y },
    { x: x - 1, y },
    { x: x - 2, y },
  ];
  state.dir = { x: 1, y: 0 };
  state.pending = null;
  state.grow = 0;
  syncOccupied(state);
  if (state.player) {
    const ahead = wrap(x + PLAYER_PELLET_AHEAD, state.cols);
    if (
      !state.occupied.has(cellKey(ahead, y)) &&
      !onLogo(state, ahead, y)
    ) {
      state.pellet = { x: ahead, y };
    } else {
      placePellet(state);
    }
  } else {
    placePellet(state);
  }
}

export function spawnLogo(state: SnakeState) {
  const head = state.body[0];
  if (!head) return;
  if (state.cols < LOGO_CELLS + 6 || state.playRows < LOGO_CELLS + 3) return;

  const harness = HARNESSES[Math.floor(Math.random() * HARNESSES.length)];
  if (!harness) return;

  // Keep it landable: far enough away to be worth a detour, close enough that
  // the snake can actually get there before the logo times out.
  const minReach = LOGO_CELLS + 4;
  const maxReach = clamp(
    Math.floor(state.cols * 0.55),
    minReach + 6,
    LOGO_REACH,
  );

  for (let attempt = 0; attempt < 60; attempt++) {
    const x = 1 + Math.floor(Math.random() * (state.cols - LOGO_CELLS - 2));
    const y = 1 + Math.floor(Math.random() * (state.playRows - LOGO_CELLS - 1));
    const cx = x + Math.floor(LOGO_CELLS / 2);
    const cy = y + Math.floor(LOGO_CELLS / 2);

    const dx = Math.min(
      Math.abs(cx - head.x),
      state.cols - Math.abs(cx - head.x),
    );
    const reach = dx + Math.abs(cy - head.y);
    if (reach < minReach || reach > maxReach) continue;

    state.logo = { harness, x, y, age: 0 };
    if (onLogo(state, state.pellet.x, state.pellet.y)) placePellet(state);
    return;
  }
}

/**
 * Greedy steering. A logo on the board outranks the pellet outright — that
 * detour is the whole point.
 */
export function think(state: SnakeState) {
  const head = state.body[0];
  if (!head) return;

  const target = state.logo
    ? {
        x: state.logo.x + Math.floor(LOGO_CELLS / 2),
        y: state.logo.y + Math.floor(LOGO_CELLS / 2),
      }
    : state.pellet;
  const tail = state.body[state.body.length - 1];
  const dir = state.dir;
  const options = [dir, { x: -dir.y, y: dir.x }, { x: dir.y, y: -dir.x }];

  let best = dir;
  let bestScore = -Infinity;
  for (const option of options) {
    if (option.x === -dir.x && option.y === -dir.y) continue;
    const nx = wrap(head.x + option.x, state.cols);
    const ny = wrap(head.y + option.y, state.playRows);
    const chasingTail = tail && nx === tail.x && ny === tail.y;
    if (state.occupied.has(cellKey(nx, ny)) && !chasingTail) continue;

    const dx = Math.min(
      Math.abs(target.x - nx),
      state.cols - Math.abs(target.x - nx),
    );
    const dy = Math.min(
      Math.abs(target.y - ny),
      state.playRows - Math.abs(target.y - ny),
    );
    const score = -(dx + dy) + Math.random() * 0.15;
    if (score > bestScore) {
      bestScore = score;
      best = option;
    }
  }
  state.dir = best;
}

export function advance(state: SnakeState) {
  if (state.player) {
    const pending = state.pending;
    if (
      pending &&
      !(pending.x === -state.dir.x && pending.y === -state.dir.y)
    ) {
      state.dir = pending;
    }
    state.pending = null;
  } else {
    think(state);
  }
  const head = state.body[0];
  if (!head) return;

  const next = {
    x: wrap(head.x + state.dir.x, state.cols),
    y: wrap(head.y + state.dir.y, state.playRows),
  };
  const tail = state.body[state.body.length - 1];
  const hit =
    state.occupied.has(cellKey(next.x, next.y)) &&
    !(tail && next.x === tail.x && next.y === tail.y);
  if (hit || state.body.length > maxLength(state)) {
    if (state.player) state.score = 0;
    spawnSnake(state);
    return;
  }

  state.body.unshift(next);

  if (onLogo(state, next.x, next.y)) {
    clearLogo(state);
    state.speech = { text: nextChatter(state), age: 0 };
    state.grow += LOGO_GROWTH;
    if (state.player) state.score += LOGO_GROWTH;
  } else if (next.x === state.pellet.x && next.y === state.pellet.y) {
    state.grow += 1;
    if (state.player) state.score += 1;
    placePellet(state);
  }

  if (state.grow > 0) state.grow -= 1;
  else state.body.pop();

  syncOccupied(state);
}

export function relayout(state: SnakeState) {
  const fit = (cell: Cell): Cell => ({
    x: wrap(cell.x, state.cols),
    y: wrap(cell.y, state.playRows),
  });
  const seen = new Set<string>();
  state.body = state.body.map(fit).filter((cell) => {
    const id = cellKey(cell.x, cell.y);
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
  if (state.body.length === 0) {
    spawnSnake(state);
    return;
  }
  state.pellet = fit(state.pellet);
  if (state.logo) {
    if (state.cols < LOGO_CELLS || state.playRows < LOGO_CELLS) {
      state.logo = null;
    } else {
      state.logo = {
        ...state.logo,
        x: clamp(state.logo.x, 0, state.cols - LOGO_CELLS),
        y: clamp(state.logo.y, 0, state.playRows - LOGO_CELLS),
      };
    }
  }
  syncOccupied(state);
  if (
    state.occupied.has(cellKey(state.pellet.x, state.pellet.y)) ||
    onLogo(state, state.pellet.x, state.pellet.y)
  ) {
    placePellet(state);
  }
}

export function boot(state: SnakeState) {
  state.booted = 0;
  state.tickAcc = 0;
  state.score = 0;
  state.pending = null;
  state.logo = null;
  state.speech = null;
  state.logoTimer = nextLogoDelay();
  spawnSnake(state);
}
