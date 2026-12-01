import { useLocale } from "../../../shared/lib/locale";
import { ARCADE_MODES, type ArcadeMode } from "../arcade/gridArcade";
import { GRID_GAMES, type GridGame } from "../arcade/gridGames";

type HudProps = {
  game: GridGame;
  mode: ArcadeMode;
  score: number;
  lives: number;
  onPickMode(mode: ArcadeMode): void;
  onRelease(): void;
};

/** The in-game status bar: score, difficulty, and the way back out. */
export function GridGameHud({
  game,
  mode,
  score,
  lives,
  onPickMode,
  onRelease,
}: HudProps) {
  const { t } = useLocale();

  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 z-10 grid grid-cols-3 items-center px-3 py-2 font-mono text-[11px] tracking-[0.14em] text-content/50">
      <span>
        {t("terminal.game.score", { score })}
        {game.lives ? (
          <span className="ml-3 text-content/35">
            {lives > 0 ? "•".repeat(lives) : t("terminal.game.over")}
          </span>
        ) : null}
      </span>
      <div className="pointer-events-auto flex justify-center gap-1">
        {ARCADE_MODES.map((id) => {
          const on = mode === id;
          return (
            <button
              key={id}
              type="button"
              tabIndex={-1}
              aria-pressed={on}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => onPickMode(id)}
              className={`cursor-pointer border px-2 py-1 ${
                on
                  ? "border-content/40 bg-content/10 text-content"
                  : "border-content/10 text-content/40 hover:border-content/25 hover:text-content/70"
              }`}
            >
              {id}
            </button>
          );
        })}
      </div>
      <div className="flex justify-end">
        <button
          type="button"
          tabIndex={-1}
          onClick={onRelease}
          className="pointer-events-auto cursor-pointer border border-content/20 bg-background-base/70 px-2 py-1 text-content/70 hover:border-content/40 hover:text-content"
        >
          <span className="text-content/35">[</span>{" "}
          {t("terminal.game.release")}{" "}
          <span className="text-content/35">]</span>
        </button>
      </div>
    </div>
  );
}

type IdleProps = {
  game: GridGame;
  index: number;
  onTakeControl(): void;
  onShowGame(index: number): void;
};

/** The idle affordance over the grid: take control, plus the game pager. */
export function GridGameIdle({
  game,
  index,
  onTakeControl,
  onShowGame,
}: IdleProps) {
  const { t } = useLocale();

  return (
    <>
      <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center opacity-0 transition-opacity duration-200 group-hover:opacity-100">
        <button
          type="button"
          tabIndex={-1}
          onMouseDown={(event) => event.preventDefault()}
          onClick={onTakeControl}
          className="pointer-events-none flex cursor-pointer items-center gap-2 border border-content/25 bg-background-base/80 px-3 py-1.5 font-mono text-[11px] tracking-[0.16em] text-content/85 shadow-lg backdrop-blur-sm group-hover:pointer-events-auto hover:border-content/45 hover:bg-content/10 hover:text-content"
        >
          <span className="text-content/40">[</span>
          {t("terminal.game.take_control")}
          <span className="text-content/25">·</span>
          {game.label}
          <span
            className="inline-block h-3 w-1.5 bg-content/75 motion-safe:group-hover:animate-pulse"
            aria-hidden
          />
          <span className="text-content/40">]</span>
        </button>
      </div>
      {GRID_GAMES.length > 1 ? (
        <div className="pointer-events-none absolute inset-x-0 bottom-1.5 z-10 flex justify-center">
          {GRID_GAMES.map((item, i) => {
            const on = i === index;
            return (
              <button
                key={item.id}
                type="button"
                tabIndex={-1}
                aria-label={item.label}
                aria-pressed={on}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => onShowGame(i)}
                className="pointer-events-auto flex h-4 w-4 cursor-pointer items-center justify-center"
              >
                <span
                  className={`block h-1.5 w-1.5 ${
                    on
                      ? "bg-content/45"
                      : "bg-content/15 hover:bg-content/30"
                  }`}
                />
              </button>
            );
          })}
        </div>
      ) : null}
    </>
  );
}
