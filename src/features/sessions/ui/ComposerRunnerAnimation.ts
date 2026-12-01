import type { RefObject } from "react";
import {
  COLLECT_POP_MS,
  EXIT_MS,
  EXIT_SINK,
  exitJumpY,
  hitsChevron,
  obstacleFromRects,
  poseAt,
  recoilAlong,
  RUNNER_INSET,
  runnerTrack,
  scaleTrackX,
  stepAlong,
  stunDone,
  stunShake,
  type Obstacle,
  type RunnerTrack,
} from "../model/composerRunner";
import {
  collectOffTrackCoins,
  createRunnerCoinState,
  spawnRunnerCoin,
  updateRunnerCoins,
} from "./ComposerRunnerCoins";
import {
  clearRunnerCoins,
  createRunnerStars,
  hideRunnerStars,
  placeRunnerSprite,
  placeRunnerStars,
  showRunnerLayer,
} from "./ComposerRunnerLayers";

const GEOMETRY_SAMPLE_MS = 100;

export type ComposerRunnerAnimationOptions = {
  boxRef: RefObject<HTMLElement | null>;
  layer: HTMLDivElement;
  sprite: HTMLDivElement;
  coinLayer: HTMLDivElement;
  starLayer: HTMLDivElement;
  busyRef: RefObject<boolean>;
  enabledRef: RefObject<boolean>;
  onExitedRef: RefObject<() => void>;
  wakeRef: RefObject<() => void>;
};

export function startComposerRunnerAnimation({
  boxRef,
  layer,
  sprite,
  coinLayer,
  starLayer,
  busyRef,
  enabledRef,
  onExitedRef,
  wakeRef,
}: ComposerRunnerAnimationOptions): () => void {
  let along = 0;
  let facing: 1 | -1 = 1;
  let prevWidth = 0;
  let last = performance.now();
  let raf = 0;
  let parked = false;
  const coinState = createRunnerCoinState(last);
  let exiting = false;
  let exitAt = 0;
  let frozenX = 0;
  let frozenFacing: 1 | -1 = 1;
  let finished = false;
  let stunning = false;
  let stunAt = 0;
  let hitAlong = 0;
  let hitFacing: 1 | -1 = 1;
  let geometryAt = -Infinity;
  let geometryBox: HTMLElement | null = null;
  let cachedTrack: RunnerTrack | null = null;
  let cachedObstacle: Obstacle | null = null;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let learned = reduced;
  const starEls = createRunnerStars(starLayer);

  showRunnerLayer(layer, false);

  const endStun = () => {
    stunning = false;
    sprite.classList.remove("mascot-stunned");
    hideRunnerStars(starEls);
  };

  const apply = (now: number) => {
    const dt = Math.min(now - last, 48);
    last = now;

    const box = boxRef.current;
    if (!enabledRef.current) {
      showRunnerLayer(layer, false);
      endStun();
      if (!busyRef.current && !finished) {
        finished = true;
        clearRunnerCoins(coinState.coins);
        onExitedRef.current();
      }
      // A pane in a background tab is disabled and stops re-rendering, so
      // `busy` can't change until the tab is shown. Draw no frames until
      // a prop does.
      parked = true;
      return;
    }
    if (!box || document.hidden) {
      showRunnerLayer(layer, false);
      return;
    }

    // Reading layout every animation frame forces WebKit to flush changes
    // when a new transcript block arrives. The runner can animate from the
    // last measured track while geometry is refreshed at a lower rate.
    if (box !== geometryBox || now - geometryAt >= GEOMETRY_SAMPLE_MS) {
      const shell = box.closest("[data-composer]");
      const review = shell?.querySelector("[data-session-review]");
      const queue = shell?.querySelector("[data-message-queue-card]");
      const ledge = review ?? queue;
      cachedTrack = runnerTrack(
        box.getBoundingClientRect(),
        ledge?.getBoundingClientRect() ?? null,
      );
      const pane = box.closest("[data-session-drop]");
      const button = pane?.querySelector("[data-jump-to-bottom]");
      cachedObstacle = obstacleFromRects(
        {
          left: cachedTrack.left,
          right: cachedTrack.left + cachedTrack.width,
          top: cachedTrack.top,
          bottom: cachedTrack.top + 8,
          width: cachedTrack.width,
        },
        button?.getBoundingClientRect() ?? null,
      );
      geometryBox = box;
      geometryAt = now;
    }
    const track = cachedTrack;
    if (!track) return;
    if (track.width <= 0) {
      showRunnerLayer(layer, false);
      return;
    }
    showRunnerLayer(layer, true);

    const insetTrack = Math.max(0, track.width - RUNNER_INSET * 2);
    if (prevWidth > 0 && prevWidth !== track.width) {
      const prevInset = Math.max(0, prevWidth - RUNNER_INSET * 2);
      along = scaleTrackX(along, prevInset, insetTrack);
      hitAlong = scaleTrackX(hitAlong, prevInset, insetTrack);
      frozenX = scaleTrackX(frozenX, prevWidth, track.width);
      for (const coin of coinState.coins) {
        coin.x = scaleTrackX(coin.x, prevWidth, track.width);
      }
    }
    prevWidth = track.width;

    if (busyRef.current) {
      if (exiting) {
        exiting = false;
        learned = reduced;
        endStun();
      }
      finished = false;
      if (!reduced && !stunning) {
        const stepped = stepAlong(along, facing, dt, insetTrack);
        along = stepped.along;
        facing = stepped.facing;
      }
    } else if (!exiting && !finished) {
      exiting = true;
      exitAt = now;
      endStun();
      const current = poseAt(along, facing, track.width, null, []);
      frozenX = current.x;
      frozenFacing = current.facing;
      for (const coin of coinState.coins) {
        if (coin.collectedAt == null) coin.collectedAt = now;
      }
    }

    if (exiting) {
      const t = reduced ? 1 : Math.min(1, (now - exitAt) / EXIT_MS);
      const y = reduced ? -EXIT_SINK : exitJumpY(t);
      placeRunnerSprite(
        sprite,
        track.left,
        track.top,
        frozenX,
        y,
        frozenFacing,
      );
      for (const coin of [...coinState.coins]) {
        const pop = Math.min(
          1,
          (now - (coin.collectedAt ?? now)) / COLLECT_POP_MS,
        );
        coin.el.style.opacity = String(1 - pop);
        if (pop >= 1) {
          coin.el.remove();
          coinState.coins.splice(coinState.coins.indexOf(coin), 1);
        }
      }
      if (t >= 1 && !finished) {
        finished = true;
        clearRunnerCoins(coinState.coins);
        onExitedRef.current();
      }
      return;
    }

    const obstacle = cachedObstacle;
    if (stunning) {
      along = recoilAlong(hitAlong, hitFacing, now - stunAt, insetTrack);
      facing = hitFacing;
      if (stunDone(now - stunAt)) {
        learned = true;
        endStun();
      }
    }

    collectOffTrackCoins(coinState.coins, track.width, now);
    // Keep grabbed coins in the pose so the hop finishes instead of snapping
    // back to the rim the frame they are collected. Skip the chevron hop
    // until the mascot has bonked it once this turn.
    const pose = poseAt(
      along,
      facing,
      track.width,
      learned ? obstacle : null,
      stunning ? [] : coinState.coins,
    );
    if (
      !stunning &&
      hitsChevron(pose.x, pose.y, pose.facing, obstacle, learned)
    ) {
      stunning = true;
      stunAt = now;
      hitAlong = along;
      hitFacing = facing;
      sprite.classList.add("mascot-stunned");
    }
    const shake = stunning ? stunShake(now - stunAt) : { x: 0, y: 0 };
    if (stunning) {
      placeRunnerStars(
        starEls,
        track.left,
        track.top,
        pose.x,
        pose.y,
        now - stunAt,
        shake.x,
        shake.y,
      );
    } else {
      hideRunnerStars(starEls);
    }
    if (!reduced && !stunning) {
      spawnRunnerCoin(coinState, coinLayer, now, track.width, pose.x, obstacle);
    }
    updateRunnerCoins(coinState, now, track, pose, stunning);

    placeRunnerSprite(
      sprite,
      track.left,
      track.top,
      pose.x,
      pose.y,
      pose.facing,
      shake.x,
      shake.y,
    );
  };

  apply(last);
  const tick = (now: number) => {
    apply(now);
    if (!parked) raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  wakeRef.current = () => {
    if (!parked) return;
    parked = false;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(tick);
  };
  return () => {
    cancelAnimationFrame(raf);
    clearRunnerCoins(coinState.coins);
    showRunnerLayer(layer, false);
  };
}
