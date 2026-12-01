/**
 * The thinking half of the arcade: pac-man's idle pathfinder and the four
 * mascots' pursuit.
 *
 * These functions read the board but never paint or advance it; they only set
 * a mover's heading, which the motion loop then walks.
 */
import {
  DIRS,
  EDIBLE_WEIGHT,
  ENERGIZER_WEIGHT,
  LOGO_WEIGHT,
  atX,
  atY,
  clamp,
  pick,
  type Ghost,
  type PacmanState,
} from "./pacmanConfig";
import {
  firstStep,
  flood,
  isOpen,
  spanX,
  tileDistance,
  wrapTx,
} from "./pacmanMaze";

/**
 * The idle brain. It runs for pellets, detours for a logo, and only goes near
 * a mascot once one is edible — the tiles around a hunting mascot are walled
 * off as far as the search is concerned.
 */
export function thinkPac(state: PacmanState) {
  const m = state.maze;
  if (!m) return;

  const danger = new Uint8Array(m.cols * m.rows);
  for (const ghost of state.ghosts) {
    if (ghost.state !== "hunt") continue;
    const gx = Math.round(atX(ghost));
    const gy = Math.round(atY(ghost));
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (Math.abs(dx) + Math.abs(dy) > 2) continue;
        const x = wrapTx(m, gx + dx);
        const y = gy + dy;
        if (y < 0 || y >= m.rows) continue;
        danger[y * m.cols + x] = 1;
      }
    }
  }
  danger[state.pac.ty * m.cols + state.pac.tx] = 0;

  const goals = () => {
    const list: { at: number; weight: number }[] = [];
    if (state.frightLeft > 0) {
      for (const ghost of state.ghosts) {
        if (ghost.state !== "fright") continue;
        const x = wrapTx(m, Math.round(atX(ghost)));
        const y = clamp(Math.round(atY(ghost)), 0, m.rows - 1);
        list.push({ at: y * m.cols + x, weight: EDIBLE_WEIGHT });
      }
    }
    if (state.logo)
      list.push({
        at: state.logo.ty * m.cols + state.logo.tx,
        weight: LOGO_WEIGHT,
      });
    for (let i = 0; i < state.pellets.length; i++) {
      const value = state.pellets[i];
      if (!value) continue;
      list.push({ at: i, weight: value === 2 ? ENERGIZER_WEIGHT : 1 });
    }
    return list;
  };

  const targets = goals();
  if (!targets.length) return;

  const search = (blocked: Uint8Array | null) => {
    const { dist, prev, start } = flood(m, state.pac.tx, state.pac.ty, blocked);
    let best: { at: number; score: number } | null = null;
    for (const goal of targets) {
      const steps = dist[goal.at] ?? -1;
      if (steps < 0) continue;
      const score = goal.weight / (steps + 1);
      if (!best || score > best.score) best = { at: goal.at, score };
    }
    if (!best) return null;
    return firstStep(m, prev, start, best.at);
  };

  const heading = search(danger) ?? search(null);
  if (!heading) return;
  if (heading.x === 0 && heading.y === 0) return;
  state.pac.dx = heading.x;
  state.pac.dy = heading.y;
}

function targetFor(state: PacmanState, ghost: Ghost) {
  const m = state.maze!;
  if (ghost.state === "eyes") return state.pen;
  if (state.ghostPhase === "scatter") return ghost.scatter;

  const px = state.pac.tx;
  const py = state.pac.ty;
  switch (ghost.kind) {
    case 0:
      return { x: px, y: py };
    case 1:
      // Cuts the corner, aiming four tiles up the road.
      return {
        x: wrapTx(m, px + state.pac.dx * 4),
        y: clamp(py + state.pac.dy * 4, 0, m.rows - 1),
      };
    case 2: {
      // Plays off the lead mascot, so the pair pincer instead of queue up.
      const lead = state.ghosts[0];
      const ax = wrapTx(m, px + state.pac.dx * 2);
      const ay = clamp(py + state.pac.dy * 2, 0, m.rows - 1);
      if (!lead) return { x: ax, y: ay };
      return {
        x: wrapTx(m, ax + spanX(m, lead.tx, ax)),
        y: clamp(ay + (ay - lead.ty), 0, m.rows - 1),
      };
    }
    default:
      // Loses its nerve up close and heads for its corner instead.
      return tileDistance(m, ghost.tx, ghost.ty, px, py) > 64
        ? { x: px, y: py }
        : ghost.scatter;
  }
}

export function steerGhost(state: PacmanState, ghost: Ghost) {
  const m = state.maze!;
  const options = DIRS.filter(
    (dir) =>
      isOpen(m, ghost.tx + dir.x, ghost.ty + dir.y) &&
      !(dir.x === -ghost.dx && dir.y === -ghost.dy),
  );
  const moves = options.length
    ? options
    : DIRS.filter((dir) => isOpen(m, ghost.tx + dir.x, ghost.ty + dir.y));
  if (!moves.length) {
    ghost.dx = 0;
    ghost.dy = 0;
    return;
  }

  if (ghost.state === "fright") {
    const choice = pick(moves);
    ghost.dx = choice.x;
    ghost.dy = choice.y;
    return;
  }

  const target = targetFor(state, ghost);
  let best = moves[0]!;
  let bestScore = Infinity;
  for (const dir of moves) {
    const score = tileDistance(
      m,
      wrapTx(m, ghost.tx + dir.x),
      ghost.ty + dir.y,
      target.x,
      target.y,
    );
    if (score < bestScore) {
      bestScore = score;
      best = dir;
    }
  }
  ghost.dx = best.x;
  ghost.dy = best.y;
}
