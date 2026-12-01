/**
 * Pac-man on the terminal grid, chased by four of the project mascots.
 *
 * Everything lives on two grids. The background grid is one cell per square,
 * which is what `stamp` paints the maze and the pellets into. On top of that
 * sits the maze lattice, `tile` cells to a side, which is what pac-man and the
 * mascots actually walk on — `sprites` hands their positions back in fractional
 * cells so the caller can draw them mid-step.
 *
 * This module is the board and its clock. The maze lives in `pacmanMaze`, the
 * mascot brains in `pacmanBrain`, the rules in `pacmanRules`, movement in
 * `pacmanMotion`, and everything that turns state into pixels in
 * `pacmanRender`.
 */
import type { ArcadeMode, GridArcade } from "./gridArcade";
import {
  BLINK_MS,
  CHASE_MS,
  LOGO_LIFE_MS,
  OVER_MS,
  SCATTER_MS,
  SPEECH_FADE_MS,
  SPEECH_HOLD_MS,
  createPacmanState,
  nextLogoDelay,
  type PacmanState,
} from "./pacmanConfig";
import { moveGhost, movePac } from "./pacmanMotion";
import {
  boot,
  clearLogo,
  collide,
  rebuild,
  respawn,
  reverse,
  say,
  spawnLogo,
} from "./pacmanRules";
import {
  bootAlpha,
  logoPickup,
  speechBubble,
  sprites,
  stamp,
} from "./pacmanRender";

export function createPacmanArcade(): GridArcade {
  const state: PacmanState = createPacmanState();

  return {
    resize(nextCols: number, nextRows: number) {
      if (nextCols === state.cols && nextRows === state.rows) return;
      const keepGame = state.player && !!state.maze;
      state.cols = nextCols;
      state.rows = nextRows;
      if (keepGame) rebuild(state);
      else boot(state);
    },

    /** Hands pac-man over to the caller; the idle brain goes quiet. */
    takeControl() {
      if (state.player) return;
      state.player = true;
      boot(state);
    },

    /** Puts the idle brain back in the seat. */
    releaseControl() {
      if (!state.player) return;
      state.player = false;
      boot(state);
    },

    /**
     * Queue the next heading. Held until pac-man reaches a tile that opens that
     * way, except for a turn on the spot, which lands immediately.
     */
    steer(x: number, y: number) {
      if (!state.player || !state.maze) return;
      if (Math.abs(x) + Math.abs(y) !== 1) return;
      if (state.status !== "run") return;
      if (
        x === -state.pac.dx &&
        y === -state.pac.dy &&
        (state.pac.dx || state.pac.dy)
      ) {
        reverse(state, state.pac);
        state.pending = null;
        return;
      }
      state.pending = { x, y };
    },

    setMode(next: ArcadeMode) {
      state.mode = next;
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
      return state.lives;
    },

    /** True while the last life is spent and the board is sitting dark. */
    gameOver() {
      return state.status === "over";
    },

    step(dt: number) {
      state.booted += dt;
      state.blink = (state.blink + dt) % BLINK_MS;
      if (!state.maze) return;

      if (state.speech) {
        state.speech.age += dt;
        if (state.speech.age >= SPEECH_HOLD_MS + SPEECH_FADE_MS)
          state.speech = null;
      }

      if (state.status !== "run") {
        state.statusLeft -= dt;
        if (state.statusLeft > 0) return;
        if (state.status === "over") {
          boot(state);
        } else if (state.status === "clear") {
          const keptScore = state.score;
          const keptLives = state.lives;
          rebuild(state);
          state.score = keptScore;
          state.lives = keptLives;
        } else if (state.player && state.lives <= 0) {
          state.status = "over";
          state.statusLeft = OVER_MS;
          say(state, ["GAME OVER"], { kind: "pac" });
        } else {
          respawn(state);
        }
        return;
      }

      if (state.frightLeft > 0) {
        state.frightLeft -= dt;
        if (state.frightLeft <= 0) {
          state.frightLeft = 0;
          state.eatenStreak = 0;
          for (const ghost of state.ghosts) {
            if (ghost.state === "fright") ghost.state = "hunt";
          }
        }
      } else {
        state.phaseLeft -= dt;
        if (state.phaseLeft <= 0) {
          state.ghostPhase =
            state.ghostPhase === "scatter" ? "chase" : "scatter";
          state.phaseLeft =
            state.ghostPhase === "scatter" ? SCATTER_MS : CHASE_MS;
          for (const ghost of state.ghosts) {
            if (ghost.state === "hunt") reverse(state, ghost);
          }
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

      movePac(state, dt);
      if (state.status !== "run") return;
      for (const ghost of state.ghosts) moveGhost(state, ghost, dt);
      collide(state);
    },

    speechBubble() {
      return speechBubble(state);
    },

    logoPickup() {
      return logoPickup(state);
    },

    sprites() {
      return sprites(state);
    },

    /** 0 → 1 over the first paint after mount or resize. */
    fade() {
      return bootAlpha(state);
    },

    stamp(out: Float32Array, stampCols: number, stampRows: number) {
      stamp(state, out, stampCols, stampRows);
    },
  };
}
