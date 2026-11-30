import { useSyncExternalStore } from "react";
import { readFlag, readNumber, writeFlag, writeNumber } from "./storage";

/**
 * One preference, declared once: the key and default feed load and save, and
 * the event name feeds the listeners that keep every window in step.
 */

type Pref<T> = {
  load: () => T;
  save: (value: T) => T;
  subscribe: (onStoreChange: () => void) => () => void;
  event?: string;
};

type FlagPrefOptions = {
  key: string;
  default: boolean;
  event?: string;
  /** Keep the value in memory when storage refuses it (display preferences). */
  keepOnWriteFailure?: boolean;
  /** `false` sends a plain event, for listeners that only refresh. */
  eventDetail?: boolean;
};

export type FlagPref = Pref<boolean> & { use: () => boolean };

type NumberPrefOptions = {
  key: string;
  default: number;
  event?: string;
  normalize?: (value: number) => number;
  /** UI scale applies the value before notifying, so its save stays quiet. */
  emitOnSave?: boolean;
};

export type NumberPref = Pref<number> & { emit: (value: number) => void };

/**
 * The storage/event subscription every preference shares. A `null` storage key
 * means "clear() ran", so it refreshes every watcher; an optional `resetUnsaved`
 * lets a flag drop an in-memory fallback before the listener reads the store.
 */
export function subscribeToStorageKeys(
  keys: string | readonly string[],
  event: string | undefined,
  onStoreChange: () => void,
  resetUnsaved?: () => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  const watched = typeof keys === "string" ? [keys] : keys;
  const onStorage = (storage: StorageEvent) => {
    if (storage.key !== null && !watched.includes(storage.key)) return;
    resetUnsaved?.();
    onStoreChange();
  };
  if (event) window.addEventListener(event, onStoreChange);
  window.addEventListener("storage", onStorage);
  return () => {
    if (event) window.removeEventListener(event, onStoreChange);
    window.removeEventListener("storage", onStorage);
  };
}

function notify<T>(event: string | undefined, value: T, detail: boolean) {
  if (!event || typeof window === "undefined") return;
  window.dispatchEvent(
    detail ? new CustomEvent<T>(event, { detail: value }) : new Event(event),
  );
}

export function defineFlagPref({
  key,
  default: fallback,
  event,
  keepOnWriteFailure = false,
  eventDetail = true,
}: FlagPrefOptions): FlagPref {
  // Holds a saved value only while storage failed to keep it, so the switch
  // still flips for this window when localStorage is unavailable.
  let unsaved: boolean | null = null;
  const load = () => unsaved ?? readFlag(key) ?? fallback;
  const save = (value: boolean) => {
    writeFlag(key, value);
    if (keepOnWriteFailure) unsaved = readFlag(key) === value ? null : value;
    notify(event, value, eventDetail);
    return load();
  };
  const resetUnsaved = () => {
    unsaved = null;
  };
  const subscribe = (onStoreChange: () => void) =>
    subscribeToStorageKeys(key, event, onStoreChange, resetUnsaved);
  const useFlag = () => useSyncExternalStore(subscribe, load, () => fallback);
  return { load, save, subscribe, use: useFlag, event };
}

export function defineNumberPref({
  key,
  default: fallback,
  event,
  normalize = (value) => value,
  emitOnSave = true,
}: NumberPrefOptions): NumberPref {
  const load = () => {
    const raw = readNumber(key);
    return raw == null ? fallback : normalize(raw);
  };
  const emit = (value: number) => notify(event, normalize(value), true);
  const save = (value: number) => {
    const next = normalize(value);
    writeNumber(key, next);
    if (emitOnSave) emit(next);
    return next;
  };
  const subscribe = (onStoreChange: () => void) =>
    subscribeToStorageKeys(key, event, onStoreChange);
  return { load, save, subscribe, emit, event };
}
