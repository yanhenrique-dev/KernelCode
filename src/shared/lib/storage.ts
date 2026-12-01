/**
 * One place to read and write the local store.
 *
 * Every setting lives in `localStorage` under a `kernelcode.` key, and every one
 * of them has to survive a private window or a full quota: a read that throws
 * falls back to the default, and a write that throws is dropped instead of
 * taking the app down. Repeating that dance in 58 load/save pairs is how the
 * settings model grew to 1758 lines.
 */

type FailureListener = (key: string, error: unknown) => void;
const failureListeners = new Set<FailureListener>();

/**
 * A write that fails is still dropped, but the UI can listen and tell the user
 * that a preference was not kept. Reads stay silent: their fallback is the
 * declared default and does not need an interruption.
 */
export function subscribeStorageFailures(listener: FailureListener): () => void {
  failureListeners.add(listener);
  return () => failureListeners.delete(listener);
}

function reportFailure(key: string, error: unknown) {
  for (const listener of failureListeners) listener(key, error);
}

/** Reads a key, falling back when the store is blocked. Never throws. */
function readRaw(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Writes a key, reporting a failure instead of taking the app down. */
function writeRaw(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch (error) {
    reportFailure(key, error);
  }
}

function removeRaw(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch (error) {
    reportFailure(key, error);
  }
}

/** The stored text, or `null` when the key is absent or storage is blocked. */
export function readString(key: string): string | null {
  return readRaw(key);
}

export function writeString(key: string, value: string): void {
  writeRaw(key, value);
}

/**
 * Writes text and lets a storage failure reach the caller. The failure is
 * still reported to `subscribeStorageFailures`, so the existing settings
 * banner keeps explaining why a preference was not kept.
 */
export function writeStringStrict(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch (error) {
    reportFailure(key, error);
    throw error;
  }
}

export function removeString(key: string): void {
  removeRaw(key);
}

/** The stored number, or `null` when it is absent or not a number. */
export function readNumber(key: string): number | null {
  const raw = readRaw(key);
  if (raw == null) return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

export function writeNumber(key: string, value: number): void {
  writeRaw(key, String(value));
}

/** The stored JSON, or `fallback` when it is absent or unreadable. */
export function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = readRaw(key);
    if (raw == null) return fallback;
    const parsed = JSON.parse(raw) as T;
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

export function writeJson(key: string, value: unknown): void {
  try {
    writeRaw(key, JSON.stringify(value));
  } catch (error) {
    // `JSON.stringify` can throw on cycles, BigInt or a throwing `toJSON`.
    // Report that like a storage failure instead of taking the caller down.
    reportFailure(key, error);
  }
}

/**
 * Writes JSON and lets a storage failure reach the caller. The keybinding
 * overrides use this: a shortcut that could not be saved has to say so
 * instead of disappearing.
 */
export function writeJsonStrict(key: string, value: unknown): void {
  let serialized: string;
  try {
    serialized = JSON.stringify(value);
  } catch (error) {
    // `JSON.stringify` can throw on cycles, BigInt or a throwing `toJSON`;
    // report it like a storage failure and still let the caller decide.
    reportFailure(key, error);
    throw error;
  }
  writeStringStrict(key, serialized);
}

export function removeValueStrict(key: string): void {
  localStorage.removeItem(key);
}

/** A boolean flag: `null` when it was never written. */
export function readFlag(key: string): boolean | null {
  const raw = readRaw(key);
  if (raw == null) return null;
  return raw === "1" || raw === "true";
}

export function writeFlag(key: string, value: boolean): void {
  writeRaw(key, value ? "1" : "0");
}
