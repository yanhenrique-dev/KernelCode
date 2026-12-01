import {
  COIN_HOVER,
  COIN_SIZE,
  COLLECT_POP_MS,
  COLLECT_POP_PX,
  coinCollected,
  jumpHeight,
  nextCoinDelay,
  pickCoinX,
  RUNNER_INSET,
  type Obstacle,
  type RunnerPose,
  type RunnerTrack,
} from "../model/composerRunner";
import { createRunnerCoin, type LiveCoin } from "./ComposerRunnerLayers";

export type RunnerCoinState = {
  coins: LiveCoin[];
  coinId: number;
  nextCoinAt: number;
};

export function createRunnerCoinState(now: number): RunnerCoinState {
  return {
    coins: [],
    coinId: 0,
    nextCoinAt: now + nextCoinDelay(true),
  };
}

export function collectOffTrackCoins(
  coins: LiveCoin[],
  trackWidth: number,
  now: number,
): void {
  for (const coin of coins) {
    if (
      coin.collectedAt == null &&
      (coin.x < RUNNER_INSET || coin.x > trackWidth - RUNNER_INSET)
    ) {
      coin.collectedAt = now;
    }
  }
}

export function spawnRunnerCoin(
  state: RunnerCoinState,
  coinLayer: HTMLElement,
  now: number,
  trackWidth: number,
  poseX: number,
  obstacle: Obstacle | null,
): void {
  const hasLive = state.coins.some((coin) => coin.collectedAt == null);
  if (hasLive || now < state.nextCoinAt) return;
  const x = pickCoinX(trackWidth, poseX, obstacle);
  if (x == null) {
    state.nextCoinAt = now + 2000;
    return;
  }
  const el = createRunnerCoin(coinLayer);
  state.coins.push({
    id: ++state.coinId,
    x,
    height: COIN_HOVER,
    el,
    collectedAt: null,
  });
}

export function updateRunnerCoins(
  state: RunnerCoinState,
  now: number,
  track: RunnerTrack,
  pose: RunnerPose,
  stunning: boolean,
): void {
  for (const coin of [...state.coins]) {
    if (!stunning && coin.collectedAt == null && coinCollected(pose, coin)) {
      coin.collectedAt = now;
      state.nextCoinAt = now + nextCoinDelay(false);
    }

    const bob = coin.collectedAt == null ? Math.sin(now / 180) * 2 : 0;
    const pop =
      coin.collectedAt == null
        ? 0
        : Math.min(1, (now - coin.collectedAt) / COLLECT_POP_MS);
    coin.el.style.setProperty(
      "--coin-x",
      `${Math.round(track.left + coin.x - COIN_SIZE / 2)}px`,
    );
    coin.el.style.setProperty(
      "--coin-y",
      `${Math.round(track.top - coin.height - COIN_SIZE / 2 - bob - COLLECT_POP_PX * pop)}px`,
    );
    coin.el.style.opacity = String(1 - pop);
    if (pop >= 1) coin.el.remove();
    if (pop >= 1 && jumpHeight(pose.x, null, [coin]) <= 0.5) {
      state.coins.splice(state.coins.indexOf(coin), 1);
    }
  }
}
