/**
 * The maze itself: generation, wrap-around, and the graph queries the mascots
 * and the idle brain walk it with.
 *
 * Every function here is pure with respect to the game — it reads a `Maze` and
 * hands back an answer, leaving the board's state to the caller.
 */
import { DIRS, clamp, shuffled, type Maze } from "./pacmanConfig";

/**
 * A braided maze: a perfect maze carved depth-first, then opened up until no
 * dead ends are left. Dead ends are the one thing pac-man can't survive, and
 * the extra loops are what give the mascots somewhere to cut you off.
 */
export function buildMaze(tileCols: number, tileRows: number): Maze {
  // Corridors sit on odd coordinates, walls on even, so both counts are odd.
  const cols = tileCols % 2 ? tileCols : tileCols - 1;
  const rows = tileRows % 2 ? tileRows : tileRows - 1;
  const wall = new Uint8Array(cols * rows).fill(1);
  const at = (x: number, y: number) => y * cols + x;
  const carve = (x: number, y: number) => {
    wall[at(x, y)] = 0;
  };
  const isWall = (x: number, y: number) => wall[at(x, y)] === 1;

  const stack: { x: number; y: number }[] = [{ x: 1, y: 1 }];
  carve(1, 1);
  while (stack.length) {
    const cur = stack[stack.length - 1]!;
    let moved = false;
    for (const dir of shuffled(DIRS)) {
      const nx = cur.x + dir.x * 2;
      const ny = cur.y + dir.y * 2;
      if (nx < 1 || ny < 1 || nx > cols - 2 || ny > rows - 2) continue;
      if (!isWall(nx, ny)) continue;
      carve(cur.x + dir.x, cur.y + dir.y);
      carve(nx, ny);
      stack.push({ x: nx, y: ny });
      moved = true;
      break;
    }
    if (!moved) stack.pop();
  }

  // Braid: every corridor with a single way out gets a second one.
  for (let y = 1; y < rows - 1; y += 2) {
    for (let x = 1; x < cols - 1; x += 2) {
      const exits = DIRS.filter((dir) => !isWall(x + dir.x, y + dir.y));
      if (exits.length > 1) continue;
      const options = shuffled(DIRS).filter(
        (dir) =>
          isWall(x + dir.x, y + dir.y) &&
          x + dir.x * 2 >= 1 &&
          y + dir.y * 2 >= 1 &&
          x + dir.x * 2 <= cols - 2 &&
          y + dir.y * 2 <= rows - 2,
      );
      const opened = options[0];
      if (opened) carve(x + opened.x, y + opened.y);
    }
  }

  // A few more loops on top, so the place doesn't read as a puzzle.
  for (let y = 1; y < rows - 1; y++) {
    for (let x = 1; x < cols - 1; x++) {
      if (!isWall(x, y)) continue;
      if ((x % 2 === 1) === (y % 2 === 1)) continue;
      if (Math.random() > 0.12) continue;
      carve(x, y);
    }
  }

  // The wrap-around tunnel, straight across the middle corridor row.
  const tunnel = clamp(
    Math.floor(rows / 2) % 2 === 1
      ? Math.floor(rows / 2)
      : Math.floor(rows / 2) + 1,
    1,
    rows - 2,
  );
  for (let x = 0; x < cols; x++) carve(x, tunnel);

  return { cols, rows, wall };
}

export function wrapTx(maze: Maze, x: number) {
  const span = maze.cols;
  return ((x % span) + span) % span;
}

export function isOpen(maze: Maze, x: number, y: number) {
  if (y < 0 || y >= maze.rows) return false;
  return maze.wall[y * maze.cols + wrapTx(maze, x)] === 0;
}

/** Shortest signed run from a to b, going the way the tunnel allows. */
export function spanX(maze: Maze, a: number, b: number) {
  const direct = b - a;
  const around = direct - Math.sign(direct) * maze.cols;
  return Math.abs(direct) <= Math.abs(around) ? direct : around;
}

export function tileDistance(
  maze: Maze,
  ax: number,
  ay: number,
  bx: number,
  by: number,
) {
  const dx = spanX(maze, ax, bx);
  const dy = by - ay;
  return dx * dx + dy * dy;
}

/** Nearest corridor to a point we'd like to put something on. */
export function nearestOpen(maze: Maze, x: number, y: number) {
  const start = {
    x: clamp(x, 1, maze.cols - 2),
    y: clamp(y, 1, maze.rows - 2),
  };
  if (isOpen(maze, start.x, start.y)) return start;
  for (let radius = 1; radius < Math.max(maze.cols, maze.rows); radius++) {
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const nx = start.x + dx;
        const ny = start.y + dy;
        if (ny < 1 || ny > maze.rows - 2) continue;
        if (isOpen(maze, nx, ny)) return { x: wrapTx(maze, nx), y: ny };
      }
    }
  }
  return start;
}

/** Flood the maze, optionally treating a few tiles as walls. */
export function flood(
  maze: Maze,
  fromX: number,
  fromY: number,
  blocked: Uint8Array | null,
) {
  const size = maze.cols * maze.rows;
  const dist = new Int32Array(size).fill(-1);
  const prev = new Int32Array(size).fill(-1);
  const queue = new Int32Array(size);
  let head = 0;
  let tail = 0;

  const start = fromY * maze.cols + fromX;
  dist[start] = 0;
  queue[tail++] = start;
  while (head < tail) {
    const at = queue[head++]!;
    const x = at % maze.cols;
    const y = (at - x) / maze.cols;
    for (const dir of DIRS) {
      const nx = wrapTx(maze, x + dir.x);
      const ny = y + dir.y;
      if (!isOpen(maze, nx, ny)) continue;
      const next = ny * maze.cols + nx;
      if (dist[next] !== -1) continue;
      if (blocked && blocked[next]) continue;
      dist[next] = dist[at]! + 1;
      prev[next] = at;
      queue[tail++] = next;
    }
  }
  return { dist, prev, start };
}

/** The heading that starts the walk from `start` towards `goal`. */
export function firstStep(
  maze: Maze,
  prev: Int32Array,
  start: number,
  goal: number,
) {
  let at = goal;
  while (prev[at] !== -1 && prev[at] !== start) at = prev[at]!;
  if (prev[at] === -1) return null;
  const x = at % maze.cols;
  const y = (at - x) / maze.cols;
  const sx = start % maze.cols;
  const sy = (start - sx) / maze.cols;
  return { x: Math.sign(spanX(maze, sx, x)), y: Math.sign(y - sy) };
}
