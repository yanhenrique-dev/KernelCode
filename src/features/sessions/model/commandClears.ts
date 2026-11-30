/**
 * Commands the user cleared from the commands panel, kept per session so
 * reopening the pane does not bring them back. Keys are row identities (the
 * shell id for live rows, the transcript call id for finished ones); a new run
 * of the same command gets a new key and shows up again on its own.
 */

const KEY = "kernelcode.commandsCleared.v1";
/** Enough history for any one session, without letting the file grow forever. */
const MAX_KEYS = 500;
/** Sessions remembered; the oldest entry is dropped first. */
const MAX_SESSIONS = 50;

type ClearedStore = Record<string, string[]>;

function readStore(): ClearedStore {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    return parsed as ClearedStore;
  } catch {
    return {};
  }
}

function writeStore(store: ClearedStore): void {
  try {
    const keys = Object.keys(store);
    for (const sessionId of keys.slice(0, Math.max(0, keys.length - MAX_SESSIONS))) {
      delete store[sessionId];
    }
    localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    /* private mode / quota: the panel still hides rows for this mount */
  }
}

export function loadClearedCommands(sessionId: string): ReadonlySet<string> {
  if (!sessionId) return new Set();
  const entries = readStore()[sessionId];
  if (!Array.isArray(entries)) return new Set();
  return new Set(
    entries.filter(
      (entry): entry is string => typeof entry === "string" && entry !== "",
    ),
  );
}

export function saveClearedCommands(
  sessionId: string,
  keys: ReadonlySet<string>,
): void {
  if (!sessionId) return;
  const store = readStore();
  store[sessionId] = [...keys].slice(-MAX_KEYS);
  writeStore(store);
}
