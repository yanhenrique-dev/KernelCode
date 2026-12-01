import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSnakeArcade } from "./snakeArcade";

/**
 * Pins the exact board the snake draws, frame by frame, before the module is
 * split. The existing suite states the game rules; this one records the
 * deterministic output those rules produce, so an extraction that changes a
 * spawn, a tick or a fade fails even if every broad assertion still holds.
 */
const SEED = 0x51a7e;

function seededRandom(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

beforeEach(() => {
  vi.spyOn(Math, "random").mockImplementation(seededRandom(SEED));
});

afterEach(() => {
  vi.restoreAllMocks();
});

function mix(hash: number, value: number) {
  let next = hash ^ (value | 0);
  next = Math.imul(next, 0x01000193);
  return next >>> 0;
}

function hashGrid(stamp: Float32Array) {
  const bytes = new Uint8Array(
    stamp.buffer,
    stamp.byteOffset,
    stamp.byteLength,
  );
  let hash = 0x811c9dc5;
  for (let index = 0; index < bytes.length; index += 1) {
    hash = Math.imul(hash ^ (bytes[index] ?? 0), 0x01000193);
  }
  return hash >>> 0;
}

const COLS = 172;
const ROWS = 28;
const FRAME_MS = 33;

describe("snake arcade characterization", () => {
  it("keeps the idle board, logos and chatter byte for byte", () => {
    const arcade = createSnakeArcade();
    arcade.resize(COLS, ROWS);
    const stamp = new Float32Array(COLS * ROWS);

    let grid = 0x811c9dc5;
    let logo = 0x811c9dc5;
    let speech = 0x811c9dc5;
    let previousLogo = "";
    let previousSpeech = "";
    let eaten = 0;
    let expired = 0;
    let shownFor = 0;
    const lines: string[] = [];

    for (let elapsed = 0; elapsed < 90_000; elapsed += FRAME_MS) {
      arcade.step(FRAME_MS);
      stamp.fill(0);
      arcade.stamp(stamp, COLS, ROWS);
      grid = mix(grid, hashGrid(stamp));
      grid = mix(grid, Math.round(arcade.fade() * 1000));

      const pickup = arcade.logoPickup();
      if (pickup) {
        shownFor += FRAME_MS;
        logo = mix(logo, pickup.x);
        logo = mix(logo, pickup.y);
        logo = mix(logo, Math.round(pickup.alpha * 1000));
        const key = `${pickup.harness}:${pickup.x},${pickup.y}`;
        if (key !== previousLogo) {
          lines.push(`logo ${key}`);
          previousLogo = key;
        }
      } else {
        if (shownFor) {
          if (shownFor < 12_000 - FRAME_MS * 2) eaten += 1;
          else expired += 1;
          shownFor = 0;
        }
        if (previousLogo) {
          lines.push("logo gone");
          previousLogo = "";
        }
      }

      const bubble = arcade.speechBubble();
      if (bubble) {
        speech = mix(speech, bubble.x);
        speech = mix(speech, bubble.y);
        speech = mix(speech, Math.round(bubble.alpha * 1000));
        if (bubble.text !== previousSpeech) {
          lines.push(`speech ${bubble.text}`);
          previousSpeech = bubble.text;
        }
      } else if (previousSpeech) {
        lines.push("speech gone");
        previousSpeech = "";
      }
    }

    expect({
      grid,
      logo,
      speech,
      eaten,
      expired,
      lines,
      score: arcade.score(),
      mode: arcade.mode(),
      controlled: arcade.controlled(),
    }).toMatchInlineSnapshot(`
      {
        "controlled": false,
        "eaten": 9,
        "expired": 0,
        "grid": 3894548949,
        "lines": [
          "logo opencode:78,6",
          "logo gone",
          "speech DIBS",
          "speech gone",
          "logo opencode:28,8",
          "logo gone",
          "speech NOM NOM NOM",
          "speech gone",
          "logo opencode:135,11",
          "logo gone",
          "speech MINE!",
          "speech gone",
          "logo opencode:6,11",
          "logo gone",
          "speech YOINK",
          "speech gone",
          "logo opencode:122,3",
          "logo gone",
          "speech BRB, EATING",
          "speech gone",
          "logo opencode:29,12",
          "logo gone",
          "speech TASTES LIKE TABS",
          "speech gone",
          "logo opencode:16,1",
          "logo gone",
          "speech GENERAL KENOBI",
          "speech gone",
          "logo opencode:120,12",
          "logo gone",
          "speech TASTES LIKE TABS",
          "speech gone",
          "logo opencode:67,12",
          "logo gone",
          "speech NO TRADEMARKS HARMED",
          "speech gone",
        ],
        "logo": 3330826153,
        "mode": "mid",
        "score": 0,
        "speech": 1324642870,
      }
    `);
  });

  it("keeps the player trace through steering, scoring and a resize", () => {
    const arcade = createSnakeArcade();
    arcade.resize(COLS, ROWS);
    arcade.takeControl();
    const stamp = new Float32Array(COLS * ROWS);
    const trace: Array<Record<string, number | string | boolean>> = [];

    const sample = (label: string) => {
      stamp.fill(0);
      arcade.stamp(stamp, COLS, ROWS);
      trace.push({
        label,
        grid: hashGrid(stamp),
        score: arcade.score(),
        fade: arcade.fade(),
        controlled: arcade.controlled(),
        mode: arcade.mode(),
      });
    };

    const step = (count: number) => {
      for (let index = 0; index < count; index += 1) arcade.step(38);
    };

    sample("start");
    step(8);
    sample("pellet");
    arcade.steer(0, 1);
    step(6);
    sample("down");
    arcade.steer(-1, 0);
    step(2);
    sample("reverse-ignored");
    arcade.steer(1, 0);
    step(4);
    sample("right");
    arcade.setMode("hard");
    step(5);
    sample("hard");
    arcade.setMode("low");
    step(5);
    sample("low");

    arcade.resize(COLS, ROWS + 4);
    trace.push({
      label: "resized",
      score: arcade.score(),
      fade: arcade.fade(),
      controlled: arcade.controlled(),
      mode: arcade.mode(),
    });
    step(10);
    sample("after-resize");

    arcade.releaseControl();
    trace.push({
      label: "released",
      score: arcade.score(),
      fade: arcade.fade(),
      controlled: arcade.controlled(),
      mode: arcade.mode(),
    });
    step(5);
    sample("idle-again");

    expect(trace).toMatchInlineSnapshot(`
      [
        {
          "controlled": true,
          "fade": 0,
          "grid": 3870336709,
          "label": "start",
          "mode": "mid",
          "score": 0,
        },
        {
          "controlled": true,
          "fade": 0.7238095238095238,
          "grid": 92102485,
          "label": "pellet",
          "mode": "mid",
          "score": 1,
        },
        {
          "controlled": true,
          "fade": 1,
          "grid": 3857037614,
          "label": "down",
          "mode": "mid",
          "score": 1,
        },
        {
          "controlled": true,
          "fade": 1,
          "grid": 4274836590,
          "label": "reverse-ignored",
          "mode": "mid",
          "score": 1,
        },
        {
          "controlled": true,
          "fade": 1,
          "grid": 1107648610,
          "label": "right",
          "mode": "mid",
          "score": 1,
        },
        {
          "controlled": true,
          "fade": 1,
          "grid": 633609570,
          "label": "hard",
          "mode": "hard",
          "score": 1,
        },
        {
          "controlled": true,
          "fade": 1,
          "grid": 1290055842,
          "label": "low",
          "mode": "low",
          "score": 1,
        },
        {
          "controlled": true,
          "fade": 1,
          "label": "resized",
          "mode": "low",
          "score": 1,
        },
        {
          "controlled": true,
          "fade": 1,
          "grid": 320824002,
          "label": "after-resize",
          "mode": "low",
          "score": 1,
        },
        {
          "controlled": false,
          "fade": 0,
          "label": "released",
          "mode": "low",
          "score": 0,
        },
        {
          "controlled": false,
          "fade": 0.4523809523809524,
          "grid": 1345186652,
          "label": "idle-again",
          "mode": "low",
          "score": 0,
        },
      ]
    `);
  });

  it("keeps the awkward-grid trace", () => {
    const trace: Array<Record<string, number | string | boolean>> = [];
    for (const [cols, rows] of [
      [8, 4],
      [12, 9],
      [20, 12],
      [3, 2],
    ] as const) {
      const arcade = createSnakeArcade();
      arcade.resize(cols, rows);
      const stamp = new Float32Array(cols * rows);
      for (let index = 0; index < 40; index += 1) {
        arcade.step(FRAME_MS);
        stamp.fill(0);
        arcade.stamp(stamp, cols, rows);
      }
      trace.push({
        label: `${cols}x${rows}`,
        grid: hashGrid(stamp),
        fade: arcade.fade(),
        logo: arcade.logoPickup()?.harness ?? "none",
        score: arcade.score(),
      });
    }
    expect(trace).toMatchInlineSnapshot(`
      [
        {
          "fade": 1,
          "grid": 3774985400,
          "label": "8x4",
          "logo": "none",
          "score": 0,
        },
        {
          "fade": 1,
          "grid": 424578129,
          "label": "12x9",
          "logo": "none",
          "score": 0,
        },
        {
          "fade": 1,
          "grid": 3378010519,
          "label": "20x12",
          "logo": "none",
          "score": 0,
        },
        {
          "fade": 1,
          "grid": 1296919391,
          "label": "3x2",
          "logo": "none",
          "score": 0,
        },
      ]
    `);
  });
});
