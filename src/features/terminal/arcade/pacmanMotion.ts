/**
 * Walking the board: turning a heading into fractional progress, and keeping
 * pac-man and the mascots on the corridor lattice.
 *
 * The brains pick a direction; this module spends the frame's `dt` moving the
 * movers and letting the rules react to whatever tile they land on.
 */
import { thinkPac, steerGhost } from "./pacmanBrain";
import {
  EYES_SPEED,
  FRIGHT_SPEED,
  GHOST_SPEED,
  pacTick,
  type Ghost,
  type PacmanState,
} from "./pacmanConfig";
import { isOpen, wrapTx } from "./pacmanMaze";
import { eatAt } from "./pacmanRules";

function ghostTick(state: PacmanState, ghost: Ghost) {
  const speed =
    ghost.state === "eyes"
      ? EYES_SPEED
      : ghost.state === "fright"
        ? FRIGHT_SPEED
        : GHOST_SPEED;
  return pacTick(state) / speed;
}

function steerPac(state: PacmanState) {
  const maze = state.maze;
  if (!maze) return;
  const pac = state.pac;
  if (state.player) {
    if (
      state.pending &&
      isOpen(maze, pac.tx + state.pending.x, pac.ty + state.pending.y)
    ) {
      pac.dx = state.pending.x;
      pac.dy = state.pending.y;
      state.pending = null;
      return;
    }
    if (isOpen(maze, pac.tx + pac.dx, pac.ty + pac.dy) && (pac.dx || pac.dy))
      return;
    pac.dx = 0;
    pac.dy = 0;
    return;
  }
  thinkPac(state);
  if (!isOpen(maze, pac.tx + pac.dx, pac.ty + pac.dy)) {
    pac.dx = 0;
    pac.dy = 0;
  }
}

/** A stopped pac-man keeps trying the buffered turn every frame. */
function steerPacIfStalled(state: PacmanState) {
  if (state.pac.dx || state.pac.dy) return;
  steerPac(state);
}

export function movePac(state: PacmanState, dt: number) {
  steerPacIfStalled(state);
  const pac = state.pac;
  if (!pac.dx && !pac.dy) return;

  const tick = pacTick(state);
  pac.progress += dt / tick;
  state.chew += dt / tick;
  while (pac.progress >= 1) {
    pac.progress -= 1;
    pac.tx = wrapTx(state.maze!, pac.tx + pac.dx);
    pac.ty = pac.ty + pac.dy;
    eatAt(state, pac.tx, pac.ty);
    if (state.status !== "run") {
      pac.progress = 0;
      return;
    }
    steerPac(state);
    if (!pac.dx && !pac.dy) {
      pac.progress = 0;
      break;
    }
  }
}

export function moveGhost(state: PacmanState, ghost: Ghost, dt: number) {
  if (ghost.state === "pen") {
    ghost.releaseIn -= dt;
    if (ghost.releaseIn > 0) return;
    ghost.state = state.frightLeft > 0 ? "fright" : "hunt";
    steerGhost(state, ghost);
    if (!ghost.dx && !ghost.dy) return;
  }
  if (!ghost.dx && !ghost.dy) {
    steerGhost(state, ghost);
    if (!ghost.dx && !ghost.dy) return;
  }

  ghost.progress += dt / ghostTick(state, ghost);
  while (ghost.progress >= 1) {
    ghost.progress -= 1;
    ghost.tx = wrapTx(state.maze!, ghost.tx + ghost.dx);
    ghost.ty = ghost.ty + ghost.dy;
    ghost.steps++;
    if (
      ghost.state === "eyes" &&
      ghost.tx === state.pen.x &&
      ghost.ty === state.pen.y
    ) {
      ghost.state = state.frightLeft > 0 ? "fright" : "hunt";
    }
    steerGhost(state, ghost);
    if (!ghost.dx && !ghost.dy) {
      ghost.progress = 0;
      break;
    }
  }
}
