/**
 * The rules of a round: pellets, lives, level flow, chatter, and the logo that
 * wanders onto the board.
 *
 * These functions own the transitions — respawn, death, clear, game over — and
 * mutate the shared `PacmanState` in place. The loop decides when to call them.
 */
import { PROJECT_MASCOTS } from "../../projects/model/projectMascots";
import { HARNESSES } from "../../sessions/model/session";
import {
  CAUGHT_CHATTER,
  CHOMP_CHATTER,
  CLEAR_MS,
  DEATH_MS,
  ENERGIZER_SCORE,
  FRIGHT_MS,
  FRUIT_CHATTER,
  FRUIT_SCORE,
  GHOST_COUNT,
  GHOST_RELEASE_MS,
  GHOST_SCORES,
  IDLE_DEATH_MS,
  IDLE_TILE,
  LOGO_LIFE_MS,
  MIN_TILE_COLS,
  MIN_TILE_ROWS,
  PELLET_SCORE,
  PLAYER_TILE,
  SCATTER_MS,
  START_LIVES,
  atX,
  atY,
  cellX,
  cellY,
  nextLogoDelay,
  pacTick,
  pick,
  shuffled,
  type Mover,
  type PacmanState,
  type Speaker,
} from "./pacmanConfig";
import { buildMaze, isOpen, nearestOpen, spanX, wrapTx } from "./pacmanMaze";

/** Never the same line twice running, whoever says it. */
export function say(
  state: PacmanState,
  lines: readonly string[],
  from: Speaker,
) {
  // A one-line announcement has no alternative to pick from — say the line
  // itself rather than echoing the previous speaker's text.
  let text = lines.length === 1 ? lines[0]! : state.lastLine;
  while (text === state.lastLine && lines.length > 1) text = pick(lines);
  state.lastLine = text;
  state.speech = { text, age: 0, from };
}

export function clearLogo(state: PacmanState) {
  state.logo = null;
  state.logoTimer = nextLogoDelay();
}

function scatterCorners(state: PacmanState) {
  const m = state.maze;
  if (!m) return [{ x: 0, y: 0 }];
  return [
    { x: m.cols - 2, y: 1 },
    { x: 1, y: 1 },
    { x: m.cols - 2, y: m.rows - 2 },
    { x: 1, y: m.rows - 2 },
  ];
}

function placeGhosts(state: PacmanState) {
  const corners = scatterCorners(state);
  const mascots = shuffled(PROJECT_MASCOTS).slice(0, GHOST_COUNT);
  state.ghosts = mascots.map((mascot, index) => ({
    mascot: mascot.name,
    kind: index,
    tx: state.pen.x,
    ty: state.pen.y,
    dx: 0,
    dy: 0,
    progress: 0,
    state: "pen",
    releaseIn: GHOST_RELEASE_MS[index] ?? 0,
    scatter: corners[index % corners.length]!,
    steps: 0,
  }));
}

/** Puts everyone back on their marks without touching the pellets. */
export function respawn(state: PacmanState) {
  state.pac = {
    tx: state.pacHome.x,
    ty: state.pacHome.y,
    dx: 0,
    dy: 0,
    progress: 0,
  };
  state.pending = null;
  state.chew = 0;
  state.frightLeft = 0;
  state.eatenStreak = 0;
  state.ghostPhase = "scatter";
  state.phaseLeft = SCATTER_MS;
  placeGhosts(state);
  state.status = "run";
  state.statusLeft = 0;
}

function fillPellets(state: PacmanState) {
  const m = state.maze;
  if (!m) return;
  state.pellets = new Uint8Array(m.cols * m.rows);
  for (let y = 0; y < m.rows; y++) {
    for (let x = 0; x < m.cols; x++) {
      if (m.wall[y * m.cols + x] === 1) continue;
      state.pellets[y * m.cols + x] = 1;
    }
  }
  // Nothing to hoover up in the pen or under pac-man's feet.
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const x = wrapTx(m, state.pen.x + dx);
      const y = state.pen.y + dy;
      if (y < 0 || y >= m.rows) continue;
      state.pellets[y * m.cols + x] = 0;
    }
  }
  state.pellets[state.pacHome.y * m.cols + state.pacHome.x] = 0;

  for (const corner of scatterCorners(state)) {
    const spot = nearestOpen(m, corner.x, corner.y);
    state.pellets[spot.y * m.cols + spot.x] = 2;
  }

  state.pelletsLeft = 0;
  for (const value of state.pellets) if (value) state.pelletsLeft++;
}

export function rebuild(state: PacmanState) {
  state.tile = state.player ? PLAYER_TILE : IDLE_TILE;
  // Sized so the maze's own border wall falls just outside the pane on all
  // four sides: the outer corridor ring lands flush with the edge, and the
  // maze reads as running past the surface instead of sitting in a margin.
  const oddUp = (count: number) => (count % 2 ? count : count + 1);
  const tileCols = oddUp(Math.ceil(state.cols / state.tile) + 2);
  const tileRows = oddUp(Math.ceil(state.rows / state.tile) + 2);
  if (tileCols < MIN_TILE_COLS || tileRows < MIN_TILE_ROWS) {
    state.maze = null;
    state.ghosts = [];
    state.pellets = new Uint8Array(0);
    state.pelletsLeft = 0;
    state.logo = null;
    state.speech = null;
    return;
  }

  state.maze = buildMaze(tileCols, tileRows);
  // One tile out on each side for the border ring, then the slack split.
  state.originX =
    -state.tile -
    Math.floor(
      (state.maze.cols * state.tile - 2 * state.tile - state.cols) / 2,
    );
  state.originY =
    -state.tile -
    Math.floor(
      (state.maze.rows * state.tile - 2 * state.tile - state.rows) / 2,
    );

  state.pen = nearestOpen(
    state.maze,
    Math.floor(state.maze.cols / 2),
    Math.floor(state.maze.rows / 2),
  );
  state.pacHome = nearestOpen(
    state.maze,
    Math.floor(state.maze.cols / 2),
    Math.floor(state.maze.rows * 0.78),
  );
  fillPellets(state);
  respawn(state);
  state.logo = null;
  state.logoTimer = nextLogoDelay();
  state.speech = null;
}

export function boot(state: PacmanState) {
  state.booted = 0;
  state.score = 0;
  state.lives = START_LIVES;
  rebuild(state);
}

/** Turn on the spot, keeping the sprite where it already is. */
export function reverse(state: PacmanState, m: Mover) {
  if (!m.dx && !m.dy) return;
  if (m.progress > 0) {
    const maze = state.maze;
    if (!maze) return;
    m.tx = wrapTx(maze, m.tx + m.dx);
    m.ty = m.ty + m.dy;
    m.progress = 1 - m.progress;
  }
  m.dx = -m.dx;
  m.dy = -m.dy;
}

export function eatAt(state: PacmanState, tx: number, ty: number) {
  const m = state.maze;
  if (!m) return;
  const at = ty * m.cols + tx;
  const value = state.pellets[at];
  if (value) {
    state.pellets[at] = 0;
    state.pelletsLeft--;
    state.score += value === 2 ? ENERGIZER_SCORE : PELLET_SCORE;
    if (value === 2) {
      state.frightLeft = FRIGHT_MS;
      state.eatenStreak = 0;
      for (const ghost of state.ghosts) {
        if (ghost.state === "hunt") {
          ghost.state = "fright";
          reverse(state, ghost);
        }
      }
    }
  }

  if (state.logo && state.logo.tx === tx && state.logo.ty === ty) {
    clearLogo(state);
    state.score += FRUIT_SCORE;
    say(state, FRUIT_CHATTER, { kind: "pac" });
  }

  if (state.pelletsLeft <= 0) {
    state.status = "clear";
    state.statusLeft = CLEAR_MS;
    say(state, ["LEVEL CLEAR"], { kind: "pac" });
  }
}

export function die(state: PacmanState) {
  state.status = "dying";
  state.statusLeft = state.player ? DEATH_MS : IDLE_DEATH_MS;
  if (state.player) state.lives = Math.max(0, state.lives - 1);
}

export function collide(state: PacmanState) {
  for (const ghost of state.ghosts) {
    if (ghost.state === "eyes" || ghost.state === "pen") continue;
    const dx = Math.abs(spanX(state.maze!, atX(ghost), atX(state.pac)));
    const dy = Math.abs(atY(ghost) - atY(state.pac));
    if (dx > 0.6 || dy > 0.6) continue;

    if (ghost.state === "fright") {
      ghost.state = "eyes";
      state.score +=
        GHOST_SCORES[Math.min(state.eatenStreak, GHOST_SCORES.length - 1)]!;
      state.eatenStreak++;
      say(state, CHOMP_CHATTER, { kind: "pac" });
      continue;
    }

    say(state, CAUGHT_CHATTER, {
      kind: "ghost",
      index: state.ghosts.indexOf(ghost),
    });
    die(state);
    return;
  }
}

export function spawnLogo(state: PacmanState) {
  const m = state.maze;
  if (!m) return;
  // Far enough to be worth a detour, close enough that pac-man can get there
  // before it times out — walls make the real walk longer than the crow flies.
  const reach = (LOGO_LIFE_MS * 0.3) / pacTick(state);
  for (let attempt = 0; attempt < 60; attempt++) {
    const x = 1 + Math.floor(Math.random() * (m.cols - 2));
    const y = 1 + Math.floor(Math.random() * (m.rows - 2));
    if (!isOpen(m, x, y)) continue;
    // The maze overhangs the pane, so keep the logo where it fits whole.
    const cells = Math.max(3, state.tile);
    if (cellX(state, x) < 0 || cellX(state, x) + cells > state.cols) continue;
    if (cellY(state, y) < 0 || cellY(state, y) + cells > state.rows) continue;
    const steps =
      Math.abs(spanX(m, state.pac.tx, x)) + Math.abs(y - state.pac.ty);
    if (steps < 4 || steps > reach) continue;
    state.logo = { harness: pick(HARNESSES), tx: x, ty: y, age: 0 };
    return;
  }
}
