import type { HarnessId } from "../../sessions/model/session";
import { drawSpeechBubble } from "../../sessions/model/speechBubble";
import type { GridArcade } from "../arcade/gridArcade";
import type { GridGame } from "../arcade/gridGames";
import {
  CELL,
  GAP,
  PITCH,
  drawGhost,
  drawPacman,
  parseContentRgb,
  parseSurfaceRgb,
} from "./terminalGridArt";

const BORDER_OPACITY = 0.06;
const PEAK_OPACITY = 0.72;
const LOGO_OPACITY = 0.7;
const BUBBLE_OPACITY = 0.9;
const PAC_OPACITY = 0.92;
const GHOST_OPACITY = 0.8;
/** How hard the bubble chases its speaker; sprites move cell by cell. */
const BUBBLE_EASE = 0.2;

export type Board = {
  game: GridGame;
  arcade: GridArcade;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  bubbleAt: { x: number; y: number } | null;
};

function createLogos(): Partial<Record<HarnessId, HTMLImageElement>> {
  // OpenCode only: render the mark live to a data URL so the arcade
  // backdrop can draw it with the same code path as before.
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    // The mark's viewBox is -4 -4 37 37; map it onto the full canvas.
    const scale = 64 / 37;
    ctx.setTransform(scale, 0, 0, scale, 4 * scale, 4 * scale);
    ctx.fillStyle = "#fff";
    ctx.fill(
      new Path2D("M20.4 5.8H8.8V23.2H20.4V5.8ZM26.2 29H3V0H26.2V29Z"),
    );
  }
  const image = new Image();
  image.src = canvas.toDataURL("image/png");
  return { opencode: image };
}

export type GridPainter = {
  resize(width: number, height: number, cols: number, rows: number): void;
  refreshTheme(): void;
  paint(board: Board): void;
};

/**
 * The cached layers and palette shared by every board: the static cell grid,
 * the logo tint buffer, and the stamp buffer reused across frames.
 */
export function createGridPainter(): GridPainter {
  const logos = createLogos();
  const tintCanvas = document.createElement("canvas");
  const tintCtx = tintCanvas.getContext("2d");
  // The cell outlines never move, so they're stroked once here and
  // blitted each frame instead of thousands of strokeRects per paint.
  const gridCanvas = document.createElement("canvas");
  const gridCtx = gridCanvas.getContext("2d");

  let width = 0;
  let height = 0;
  let cols = 0;
  let rows = 0;
  let stamp = new Float32Array(0);
  let rgb = parseContentRgb();
  let surfaceRgb = parseSurfaceRgb();

  const drawGrid = () => {
    if (!gridCtx || width <= 0 || height <= 0) return;
    const dpr = window.devicePixelRatio || 1;
    gridCanvas.width = Math.floor(width * dpr);
    gridCanvas.height = Math.floor(height * dpr);
    gridCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    gridCtx.lineWidth = 1;
    gridCtx.strokeStyle = `rgba(${rgb}, ${BORDER_OPACITY})`;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        gridCtx.strokeRect(
          x * PITCH + 0.5,
          y * PITCH + 0.5,
          CELL - 1,
          CELL - 1,
        );
      }
    }
  };

  const resize = (
    nextWidth: number,
    nextHeight: number,
    nextCols: number,
    nextRows: number,
  ) => {
    width = nextWidth;
    height = nextHeight;
    cols = nextCols;
    rows = nextRows;
    drawGrid();
  };

  const refreshTheme = () => {
    const next = parseContentRgb();
    surfaceRgb = parseSurfaceRgb();
    if (next === rgb) return;
    rgb = next;
    drawGrid();
  };

  const paint = (board: Board) => {
    const { ctx, arcade } = board;
    const dim = arcade.controlled() ? 1 : board.game.idleDim;
    if (stamp.length === cols * rows) stamp.fill(0);
    else stamp = new Float32Array(cols * rows);
    arcade.stamp(stamp, cols, rows);

    const fade = arcade.fade();
    ctx.clearRect(0, 0, width, height);

    const peak = PEAK_OPACITY * dim;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const fillOpacity = (stamp[y * cols + x] ?? 0) * peak;
        if (fillOpacity > 0.02) {
          ctx.fillStyle = `rgba(${rgb}, ${fillOpacity})`;
          ctx.fillRect(x * PITCH, y * PITCH, CELL, CELL);
        }
      }
    }
    if (fade > 0 && gridCanvas.width > 0) {
      ctx.globalAlpha = fade;
      ctx.drawImage(gridCanvas, 0, 0, width, height);
      ctx.globalAlpha = 1;
    }

    const pickup = arcade.logoPickup();
    const logo = pickup ? logos[pickup.harness] : null;
    if (pickup && logo?.complete && logo.naturalWidth) {
      const span = pickup.cells * PITCH - GAP;
      const dx = pickup.x * PITCH;
      const dy = pickup.y * PITCH;
      ctx.globalAlpha = pickup.alpha * LOGO_OPACITY * dim;
      if (tintCtx) {
        const size = Math.max(1, Math.ceil(span));
        if (tintCanvas.width !== size || tintCanvas.height !== size) {
          tintCanvas.width = size;
          tintCanvas.height = size;
        } else {
          tintCtx.clearRect(0, 0, size, size);
        }
        tintCtx.globalCompositeOperation = "source-over";
        tintCtx.drawImage(logo, 0, 0, size, size);
        tintCtx.globalCompositeOperation = "source-in";
        tintCtx.fillStyle = `rgb(${rgb})`;
        tintCtx.fillRect(0, 0, size, size);
        ctx.drawImage(tintCanvas, dx, dy, span, span);
      } else {
        ctx.drawImage(logo, dx, dy, span, span);
      }
      ctx.globalAlpha = 1;
    }

    for (const sprite of arcade.sprites()) {
      const opacity =
        sprite.alpha *
        dim *
        (sprite.kind === "pacman" ? PAC_OPACITY : GHOST_OPACITY);
      if (opacity <= 0.02) continue;
      const fill = `rgba(${rgb}, ${opacity})`;
      if (sprite.kind === "pacman") drawPacman(ctx, sprite, fill);
      else drawGhost(ctx, sprite, fill);
    }

    const bubble = arcade.speechBubble();
    if (!bubble) {
      board.bubbleAt = null;
      return;
    }

    const target = { x: bubble.x * PITCH, y: bubble.y * PITCH };
    // Ease towards the speaker, but snap when they wrap through a tunnel
    // so the bubble doesn't sail across the whole canvas to catch up.
    const wrapped =
      board.bubbleAt && Math.abs(target.x - board.bubbleAt.x) > width / 3;
    board.bubbleAt =
      !board.bubbleAt || wrapped
        ? target
        : {
            x: board.bubbleAt.x + (target.x - board.bubbleAt.x) * BUBBLE_EASE,
            y: board.bubbleAt.y + (target.y - board.bubbleAt.y) * BUBBLE_EASE,
          };

    drawSpeechBubble(
      ctx,
      bubble.text,
      board.bubbleAt.x,
      board.bubbleAt.y,
      CELL,
      { width, height },
      bubble.alpha * BUBBLE_OPACITY * dim,
      { fg: `rgb(${rgb})`, bg: `rgb(${surfaceRgb})` },
    );
  };

  return { resize, refreshTheme, paint };
}
