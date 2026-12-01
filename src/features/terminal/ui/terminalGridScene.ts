import type { RefObject } from "react";
import { GRID_GAMES } from "../arcade/gridGames";
import { PITCH } from "./terminalGridArt";
import { createGridPainter, type Board } from "./terminalGridPaint";

const FRAME_MS = 33;
/** The slide transition, plus a frame of slack, while both boards show. */
const SLIDE_MS = 800;

export type GridSceneRefs = {
  index: RefObject<number>;
  playing: RefObject<boolean>;
  slideAt: RefObject<number>;
  score: RefObject<number>;
  lives: RefObject<number>;
};

export type GridSceneOptions = {
  root: HTMLElement;
  canvases: readonly (HTMLCanvasElement | null)[];
  refs: GridSceneRefs;
  onScore(score: number): void;
  onLives(lives: number): void;
};

export type GridScene = {
  board(index: number): Board | undefined;
  dispose(): void;
};

/**
 * Wires one arcade board per canvas and runs the shared animation loop. The
 * scene owns the pixels, resize handling, and the observers; the caller keeps
 * the React state and tells the loop which board is current.
 */
export function createGridScene({
  root,
  canvases,
  refs,
  onScore,
  onLives,
}: GridSceneOptions): GridScene | null {
  const boards: Board[] = [];
  for (let i = 0; i < GRID_GAMES.length; i++) {
    const canvas = canvases[i];
    const ctx = canvas?.getContext("2d");
    const spec = GRID_GAMES[i];
    if (!canvas || !ctx || !spec) return null;
    boards.push({
      game: spec,
      arcade: spec.create(),
      canvas,
      ctx,
      bubbleAt: null,
    });
  }

  const painter = createGridPainter();
  let raf = 0;
  let width = 0;
  let height = 0;
  let lastFrame = 0;

  // Hidden tabs collapse to zero size, so the loop parks itself there and
  // the resize observer wakes it once the pane shows again.
  const start = () => {
    if (raf || document.hidden || width <= 0 || height <= 0) return;
    lastFrame = 0;
    raf = requestAnimationFrame(draw);
  };

  const layout = () => {
    const rect = root.getBoundingClientRect();
    width = rect.width;
    height = rect.height;
    if (width <= 0 || height <= 0) return;

    const dpr = window.devicePixelRatio || 1;
    const nextCols = Math.ceil(width / PITCH);
    const nextRows = Math.ceil(height / PITCH);

    for (const board of boards) {
      board.canvas.width = Math.floor(width * dpr);
      board.canvas.height = Math.floor(height * dpr);
      board.canvas.style.width = `${width}px`;
      board.canvas.style.height = `${height}px`;
      board.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      board.arcade.resize(nextCols, nextRows);
    }

    painter.resize(width, height, nextCols, nextRows);
    start();
  };

  function draw(time: number) {
    if (document.hidden || width <= 0 || height <= 0) {
      raf = 0;
      return;
    }
    raf = requestAnimationFrame(draw);
    if (time - lastFrame < FRAME_MS) return;
    const dt = lastFrame ? time - lastFrame : FRAME_MS;
    lastFrame = time;

    const current = refs.index.current;
    const controlled = refs.playing.current;
    // Only the board on screen needs pixels, bar mid-slide when two show.
    const sliding = time - refs.slideAt.current < SLIDE_MS;

    for (let i = 0; i < boards.length; i++) {
      const board = boards[i];
      if (!board) continue;
      // A live game only ticks the board you're on; idle keeps neighbours
      // moving so a slide doesn't reveal a frozen frame.
      if (controlled && i !== current) continue;
      board.arcade.step(dt);
      if (i === current || sliding) painter.paint(board);
    }

    const active = boards[current];
    if (!active || !controlled) return;

    const nextScore = active.arcade.score();
    if (nextScore !== refs.score.current) {
      refs.score.current = nextScore;
      onScore(nextScore);
    }
    const nextLives = active.arcade.lives();
    if (nextLives !== refs.lives.current) {
      refs.lives.current = nextLives;
      onLives(nextLives);
    }
  }

  layout();

  document.addEventListener("visibilitychange", start);

  const resizeObserver = new ResizeObserver(layout);
  resizeObserver.observe(root);

  const themeObserver = new MutationObserver(() => {
    painter.refreshTheme();
  });
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["style", "class"],
  });

  return {
    board: (index) => boards[index],
    dispose: () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", start);
      resizeObserver.disconnect();
      themeObserver.disconnect();
    },
  };
}
