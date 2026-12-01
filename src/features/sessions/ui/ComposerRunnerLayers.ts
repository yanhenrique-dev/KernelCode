import {
  COIN_EDGE_PATH,
  COIN_FACE_PATH,
  COIN_SIZE,
  RUNNER_SIZE,
  STAR_COUNT,
  STAR_EDGE_PATH,
  STAR_FACE_PATH,
  STAR_SIZE,
  spriteClipBottom,
  stunStars,
  type Coin,
} from "../model/composerRunner";

export type LiveCoin = Coin & {
  el: HTMLDivElement;
  collectedAt: number | null;
};

const COIN_SVG = `<svg viewBox="0 0 8 8" width="${COIN_SIZE}" height="${COIN_SIZE}" shape-rendering="crispEdges" fill="#e8b923" aria-hidden="true"><path class="composer-coin-face" d="${COIN_FACE_PATH}"/><path class="composer-coin-edge" d="${COIN_EDGE_PATH}"/></svg>`;
const STAR_SVG = `<svg viewBox="0 0 8 8" width="${STAR_SIZE}" height="${STAR_SIZE}" shape-rendering="crispEdges" fill="#f4e27a" aria-hidden="true"><path class="composer-coin-face" d="${STAR_FACE_PATH}"/><path class="composer-coin-edge" d="${STAR_EDGE_PATH}"/></svg>`;

export function createRunnerStars(starLayer: HTMLElement): HTMLDivElement[] {
  return Array.from({ length: STAR_COUNT }, () => {
    const el = document.createElement("div");
    el.className = "absolute top-0 left-0";
    el.style.width = `${STAR_SIZE}px`;
    el.style.height = `${STAR_SIZE}px`;
    el.style.opacity = "0";
    el.style.filter = "drop-shadow(0 1px 0 rgba(0,0,0,0.45))";
    el.style.transform =
      "translate3d(var(--star-x, -64px), var(--star-y, -64px), 0)";
    el.innerHTML = STAR_SVG;
    starLayer.append(el);
    return el;
  });
}

// Not `visibility: hidden`: the sprites' looping CSS animations would
// keep running behind it.
export function showRunnerLayer(layer: HTMLElement, shown: boolean): void {
  layer.style.display = shown ? "" : "none";
}

export function placeRunnerSprite(
  sprite: HTMLElement,
  boxLeft: number,
  boxTop: number,
  x: number,
  y: number,
  facing: 1 | -1,
  shakeX = 0,
  shakeY = 0,
): void {
  sprite.style.setProperty(
    "--runner-x",
    `${Math.round(boxLeft + x - RUNNER_SIZE / 2 + shakeX)}px`,
  );
  sprite.style.setProperty(
    "--runner-y",
    `${Math.round(boxTop - RUNNER_SIZE - y + 1 + shakeY)}px`,
  );
  sprite.style.setProperty("--runner-facing", String(facing));
  sprite.style.setProperty("--runner-clip", `${spriteClipBottom(y)}px`);
}

export function hideRunnerStars(starEls: HTMLElement[]): void {
  for (const el of starEls) el.style.opacity = "0";
}

export function placeRunnerStars(
  starEls: HTMLElement[],
  boxLeft: number,
  boxTop: number,
  x: number,
  y: number,
  elapsed: number,
  shakeX = 0,
  shakeY = 0,
): void {
  const spriteLeft = boxLeft + x - RUNNER_SIZE / 2 + shakeX;
  const spriteTop = boxTop - RUNNER_SIZE - y + 1 + shakeY;
  const poses = stunStars(elapsed);
  for (let i = 0; i < starEls.length; i++) {
    const el = starEls[i];
    const star = poses[i];
    if (!star) {
      el.style.opacity = "0";
      continue;
    }
    el.style.setProperty("--star-x", `${Math.round(spriteLeft + star.dx)}px`);
    el.style.setProperty("--star-y", `${Math.round(spriteTop + star.dy)}px`);
    el.style.opacity = String(star.opacity);
  }
}

export function clearRunnerCoins(coins: LiveCoin[]): void {
  for (const coin of coins) coin.el.remove();
  coins.length = 0;
}

export function createRunnerCoin(coinLayer: HTMLElement): HTMLDivElement {
  const el = document.createElement("div");
  el.className = "absolute top-0 left-0";
  el.style.width = `${COIN_SIZE}px`;
  el.style.height = `${COIN_SIZE}px`;
  el.style.transform =
    "translate3d(var(--coin-x, -64px), var(--coin-y, -64px), 0)";
  el.style.filter = "drop-shadow(0 1px 0 rgba(0,0,0,0.45))";
  el.innerHTML = COIN_SVG;
  coinLayer.append(el);
  return el;
}
