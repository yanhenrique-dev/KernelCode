import { useCallback, useEffect, useRef, useState } from "react";
import { type ArcadeMode } from "../arcade/gridArcade";
import {
  GRID_GAMES,
  SLIDE_HOLD_MS,
  stepSlider,
} from "../arcade/gridGames";
import { GridGameHud, GridGameIdle } from "./TerminalGridOverlay";
import { createGridScene, type GridScene } from "./terminalGridScene";

const HEADING: Record<string, { x: number; y: number }> = {
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  w: { x: 0, y: -1 },
  a: { x: -1, y: 0 },
  s: { x: 0, y: 1 },
  d: { x: 1, y: 0 },
};

export function TerminalGridBackground() {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRefs = useRef<(HTMLCanvasElement | null)[]>([]);
  const sceneRef = useRef<GridScene | null>(null);
  const indexRef = useRef(0);
  const playingRef = useRef(false);
  const scoreRef = useRef(0);
  const livesRef = useRef(0);
  const slideAtRef = useRef(0);
  const [playing, setPlaying] = useState(false);
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(3);
  const [mode, setMode] = useState<ArcadeMode>("mid");
  const [slide, setSlide] = useState<{ index: number; dir: 1 | -1 }>({
    index: 0,
    dir: 1,
  });
  const [hovered, setHovered] = useState(false);

  // The animation loop reads these snapshots asynchronously; keep them in an
  // Effect so render stays pure. Declared before the loop's setup Effect so
  // the first frame already sees the mounted values.
  useEffect(() => {
    indexRef.current = slide.index;
    playingRef.current = playing;
  }, [slide.index, playing]);

  const game = GRID_GAMES[slide.index] ?? GRID_GAMES[0]!;

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const scene = createGridScene({
      root,
      canvases: canvasRefs.current,
      refs: {
        index: indexRef,
        playing: playingRef,
        slideAt: slideAtRef,
        score: scoreRef,
        lives: livesRef,
      },
      onScore: setScore,
      onLives: setLives,
    });
    if (!scene) return;
    sceneRef.current = scene;

    return () => {
      scene.dispose();
      sceneRef.current = null;
    };
  }, []);

  const takeControl = useCallback(() => {
    const board = sceneRef.current?.board(indexRef.current);
    board?.arcade.setMode(mode);
    board?.arcade.takeControl();
    scoreRef.current = 0;
    livesRef.current = board?.arcade.lives() ?? 0;
    setScore(0);
    setLives(livesRef.current);
    setPlaying(true);
    const active = document.activeElement;
    if (active instanceof HTMLElement) active.blur();
  }, [mode]);

  const pickMode = useCallback((next: ArcadeMode) => {
    const board = sceneRef.current?.board(indexRef.current);
    board?.arcade.setMode(next);
    setMode(next);
  }, []);

  const releaseControl = useCallback(() => {
    sceneRef.current?.board(indexRef.current)?.arcade.releaseControl();
    scoreRef.current = 0;
    setScore(0);
    setPlaying(false);
  }, []);

  useEffect(() => {
    slideAtRef.current = performance.now();
  }, [slide.index]);

  const showGame = useCallback((next: number) => {
    if (next === indexRef.current) return;
    setSlide({
      index: next,
      dir: next > indexRef.current ? 1 : -1,
    });
  }, []);

  useEffect(() => {
    if (playing || hovered || GRID_GAMES.length < 2) return;

    const id = window.setInterval(() => {
      // A background tab has no layout box; don't re-render it to slide.
      if (document.hidden || !rootRef.current?.offsetParent) return;
      setSlide((current) =>
        stepSlider(current.index, current.dir, GRID_GAMES.length),
      );
    }, SLIDE_HOLD_MS);
    return () => window.clearInterval(id);
  }, [playing, hovered, slide.index]);

  useEffect(() => {
    if (!playing) return;

    const root = rootRef.current;
    root?.focus();
    const onWheel = (event: WheelEvent) => event.preventDefault();
    root?.addEventListener("wheel", onWheel, { passive: false });

    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.isComposing) {
        return;
      }
      const active = document.activeElement;
      if (
        active !== root &&
        !(active instanceof Node && root?.contains(active))
      ) {
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        releaseControl();
        return;
      }
      const heading = HEADING[event.key] ?? HEADING[event.key.toLowerCase()];
      if (!heading) return;
      event.preventDefault();
      event.stopPropagation();
      sceneRef.current
        ?.board(indexRef.current)
        ?.arcade.steer(heading.x, heading.y);
    };

    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      root?.removeEventListener("wheel", onWheel);
    };
  }, [playing, releaseControl]);

  return (
    <div
      ref={rootRef}
      tabIndex={playing ? 0 : -1}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onMouseDown={() => {
        if (playing) rootRef.current?.focus();
      }}
      aria-label={playing ? game.playLabel : undefined}
      className={
        playing
          ? "absolute inset-0 z-20 overflow-hidden bg-background-base outline-none focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent"
          : "group pointer-events-auto absolute inset-x-0 top-0 z-0 h-48"
      }
    >
      <div
        className={
          playing
            ? "absolute inset-0 overflow-hidden"
            : "absolute inset-0 overflow-hidden [mask-image:linear-gradient(to_bottom,#000_65%,transparent_100%)]"
        }
      >
        <div
          className={`flex h-full motion-reduce:transition-none ${
            playing ? "" : "transition-transform duration-700 ease-in-out"
          }`}
          style={{ transform: `translateX(-${slide.index * 100}%)` }}
        >
          {GRID_GAMES.map((item, i) => (
            <div
              key={item.id}
              className="relative h-full w-full min-w-full shrink-0"
            >
              <canvas
                ref={(el) => {
                  canvasRefs.current[i] = el;
                }}
                className="absolute inset-0 h-full w-full"
                aria-hidden
              />
            </div>
          ))}
        </div>
      </div>

      {playing ? (
        <GridGameHud
          game={game}
          mode={mode}
          score={score}
          lives={lives}
          onPickMode={pickMode}
          onRelease={releaseControl}
        />
      ) : (
        <GridGameIdle
          game={game}
          index={slide.index}
          onTakeControl={takeControl}
          onShowGame={showGame}
        />
      )}
    </div>
  );
}
