import type { BackgroundAdjust } from "./chatBackground/config";
import {
  normalizeRenderAdjust,
  type RenderAdjust,
} from "./chatBackground/adjust";
import { ByteLruCache } from "./chatBackground/workerCache";
import {
  clampMaxSide,
  effectCacheKey,
  effectiveLight,
  pruneByRevision,
  type EffectWorkerResponse,
} from "./chatBackground/effectShared";
import type { NewThreadBackgroundEffect } from "./backgroundEffectType";

import { logWarn } from "../../../shared/lib/log";

type Pending = {
  resolve: (result?: Blob) => void;
  reject: (error: Error) => void;
  /** Detaches an AbortSignal listener when this request settles. */
  dispose?: () => void;
};

type BackgroundRenderOptions = {
  adjust?: BackgroundAdjust | RenderAdjust;
  params?: Record<string, number | string>;
  /** 512 while a control is being dragged, 2048 on release. */
  maxSide?: number;
  signal?: AbortSignal;
};

let worker: Worker | null = null;
let nextRequestId = 0;
let appliedRevision = 0;
let activeObjectUrl: string | null = null;
let applyController: AbortController | null = null;
const pending = new Map<number, Pending>();
const loadedSources = new Map<string, Promise<void>>();
const effectCache = new Map<string, Promise<Blob>>();
/** Completed PNGs are the memory-heavy part: bound them by bytes, not count. */
const completedEffects = new ByteLruCache<Blob>(
  48 * 1024 * 1024,
  (blob) => blob.size,
);
/** A revision can hold every slider value tried so far; cap in-flight renders. */
const MAX_CACHED_VARIANTS = 16;

function pruneToLimit(map: Map<string, unknown>) {
  while (map.size > MAX_CACHED_VARIANTS) {
    const oldest = map.keys().next().value;
    if (oldest === undefined) break;
    map.delete(oldest);
  }
}

/** A request is removed together with its abort listener, on every path. */
function takePending(id: number): Pending | undefined {
  const request = pending.get(id);
  if (!request) return undefined;
  pending.delete(id);
  request.dispose?.();
  return request;
}

/** A worker that fails to boot rejects whatever is in flight and is dropped,
 * so the next request starts a fresh one instead of hanging forever. */
function failWorker(message: string) {
  const error = new Error(message);
  for (const request of pending.values()) {
    request.dispose?.();
    request.reject(error);
  }
  pending.clear();
  worker?.terminate?.();
  worker = null;
}

/** A transient fetch or worker error must remain retryable. */
function forgetOnReject<K>(map: Map<K, Promise<unknown>>, key: K) {
  const entry = map.get(key);
  entry?.catch(() => {
    if (map.get(key) === entry) map.delete(key);
  });
}

function abortError() {
  const error = new Error("The background render was cancelled.");
  error.name = "AbortError";
  return error;
}

function backgroundWorker() {
  if (worker) return worker;
  worker = new Worker(
    new URL("./newThreadBackgroundEffects.worker.ts", import.meta.url),
    { type: "module" },
  );
  worker.onmessage = ({ data }: MessageEvent<EffectWorkerResponse>) => {
    const request = takePending(data.id);
    if (!request) return;
    if (data.cancelled) request.reject(abortError());
    else if (data.error) request.reject(new Error(data.error));
    else request.resolve(data.result);
  };
  worker.onerror = (event) => {
    failWorker(
      event.message || "The background renderer failed to start.",
    );
  };
  worker.onmessageerror = () =>
    failWorker("The background renderer returned an unreadable message.");
  return worker;
}

function request(
  message: object,
  transfer?: Transferable[],
  signal?: AbortSignal,
) {
  const id = ++nextRequestId;
  return new Promise<Blob | undefined>((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError());
      return;
    }
    let dispose: (() => void) | undefined;
    const cancel = () => {
      if (!takePending(id)) return;
      backgroundWorker().postMessage({ kind: "cancel", id });
      reject(abortError());
    };
    if (signal) {
      signal.addEventListener("abort", cancel, { once: true });
      dispose = () => signal.removeEventListener("abort", cancel);
    }
    pending.set(id, { resolve, reject, dispose });
    try {
      backgroundWorker().postMessage({ ...message, id }, transfer ?? []);
    } catch (error) {
      takePending(id)?.reject(error instanceof Error ? error : new Error(String(error)));
    }
  });
}

async function ensureSource(sourceKey: string, src: string) {
  let loading = loadedSources.get(sourceKey);
  if (!loading) {
    loading = fetch(src)
      .then((response) => {
        if (!response.ok)
          throw new Error("Unable to read the background image.");
        return response.arrayBuffer();
      })
      .then(async (bytes) => {
        await request({ kind: "load", sourceKey, bytes }, [bytes]);
      });
    loadedSources.set(sourceKey, loading);
    pruneByRevision(loadedSources);
    forgetOnReject(loadedSources, sourceKey);
  }
  return loading;
}

function renderMessage(input: {
  sourceKey: string;
  effect: NewThreadBackgroundEffect;
  light: boolean;
  adjust: RenderAdjust;
  maxSide: number;
  params?: Record<string, number | string>;
}) {
  return {
    kind: "render" as const,
    sourceKey: input.sourceKey,
    effect: input.effect,
    light: effectiveLight(input.effect, input.light),
    adjust: input.adjust,
    maxSide: input.maxSide,
    params: input.params,
  };
}

export async function prepareNewThreadBackgroundEffect(
  sourceKey: string,
  src: string,
  effect: NewThreadBackgroundEffect,
  light: boolean,
  options?: BackgroundRenderOptions,
): Promise<Blob> {
  const adjust = normalizeRenderAdjust(options?.adjust);
  const maxSide = clampMaxSide(options?.maxSide);
  const key = effectCacheKey({
    sourceKey,
    effect,
    light,
    maxSide,
    adjust,
    params: options?.params,
  });
  const completed = completedEffects.get(key);
  if (completed) return completed;
  const signal = options?.signal;
  const message = renderMessage({
    sourceKey,
    effect,
    light,
    adjust,
    maxSide,
    params: options?.params,
  });
  // A consumer with an AbortSignal owns its request; sharing an in-flight
  // promise would let one consumer cancel the work of another.
  if (signal) {
    await ensureSource(sourceKey, src);
    const result = await request(message, undefined, signal);
    if (!result) throw new Error("The background effect returned no image.");
    completedEffects.set(key, result);
    pruneByRevision(completedEffects);
    return result;
  }
  let prepared = effectCache.get(key);
  if (!prepared) {
    prepared = ensureSource(sourceKey, src).then(async () => {
      const result = await request(message);
      if (!result) throw new Error("The background effect returned no image.");
      return result;
    });
    effectCache.set(key, prepared);
    pruneByRevision(effectCache);
    pruneToLimit(effectCache);
    forgetOnReject(effectCache, key);
  }
  const result = await prepared;
  completedEffects.set(key, result);
  pruneByRevision(completedEffects);
  return result;
}

function releaseApplyController(controller: AbortController) {
  if (applyController === controller) applyController = null;
}

export function clearPreparedNewThreadBackground(): void {
  appliedRevision += 1;
  applyController?.abort();
  applyController = null;
  if (activeObjectUrl) URL.revokeObjectURL(activeObjectUrl);
  activeObjectUrl = null;
  document.documentElement.style.removeProperty("--chat-background-image");
  document.documentElement.classList.remove("chat-background-effect-ready");
  document.documentElement.classList.remove("chat-background-gradient-blur");
}

export async function applyPreparedNewThreadBackground(
  sourceKey: string,
  src: string,
  effect: NewThreadBackgroundEffect,
  light: boolean,
  options?: BackgroundRenderOptions,
): Promise<void> {
  const revision = ++appliedRevision;
  applyController?.abort();
  const controller = new AbortController();
  applyController = controller;
  const external = options?.signal;
  const forwardAbort = () => controller.abort();
  if (external) {
    if (external.aborted) controller.abort();
    else external.addEventListener("abort", forwardAbort, { once: true });
  }
  const root = document.documentElement;
  root.classList.remove("chat-background-effect-ready");
  root.classList.toggle(
    "chat-background-gradient-blur",
    effect === "gradient-blur",
  );
  try {
    if (effect === "none" || effect === "gradient-blur") {
      if (activeObjectUrl) URL.revokeObjectURL(activeObjectUrl);
      activeObjectUrl = null;
      root.style.setProperty(
        "--chat-background-image",
        `url(${JSON.stringify(src)})`,
      );
      requestAnimationFrame(() => {
        if (revision === appliedRevision && !controller.signal.aborted) {
          root.classList.add("chat-background-effect-ready");
        }
      });
      return;
    }
    let blob: Blob;
    try {
      blob = await prepareNewThreadBackgroundEffect(
        sourceKey,
        src,
        effect,
        light,
        {
          adjust: options?.adjust,
          params: options?.params,
          maxSide: options?.maxSide,
          signal: controller.signal,
        },
      );
    } catch (cause) {
      if (controller.signal.aborted || revision !== appliedRevision) return;
      logWarn(
        "[chat-background] Effect render failed; using the original image.",
        cause,
      );
      root.style.setProperty(
        "--chat-background-image",
        `url(${JSON.stringify(src)})`,
      );
      root.classList.add("chat-background-effect-ready");
      return;
    }
    if (controller.signal.aborted || revision !== appliedRevision) return;
    const objectUrl = URL.createObjectURL(blob);
    if (activeObjectUrl) URL.revokeObjectURL(activeObjectUrl);
    activeObjectUrl = objectUrl;
    root.style.setProperty(
      "--chat-background-image",
      `url(${JSON.stringify(objectUrl)})`,
    );
    requestAnimationFrame(() => {
      if (revision === appliedRevision && !controller.signal.aborted) {
        root.classList.add("chat-background-effect-ready");
      }
    });
  } finally {
    external?.removeEventListener("abort", forwardAbort);
    releaseApplyController(controller);
  }
}
