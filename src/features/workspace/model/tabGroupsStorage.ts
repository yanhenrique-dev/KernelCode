import { projectKey, projectName } from "../../../shared/lib/paths";
import { knownProjectPaths } from "../../projects/model/recents";

export const COLOR_KEY = "kernelcode:tab-group:colors";
export const CUSTOM_COLOR_KEY = "kernelcode:tab-group:custom-colors";
export const LABEL_KEY = "kernelcode:tab-group:labels";
export const LABELS_CHANGED = "kernelcode:tab-group-labels-changed";
export const LOGO_KEY = "kernelcode:tab-group:logos";
export const MASCOT_KEY = "kernelcode:tab-group:mascots";

export const APPEARANCE_KEYS = [
  COLOR_KEY,
  CUSTOM_COLOR_KEY,
  LABEL_KEY,
  LOGO_KEY,
  MASCOT_KEY,
] as const;

const KEY_VERSION_KEY = "kernelcode:tab-group:key-version";
const KEY_VERSION = "2";
/** Guards the reads the migration itself makes. */
let migrating = false;
/** One attempt per storage instance, so an unfinished pass is not re-run hot. */
let attemptedFor: unknown = null;

export function readRecord(key: string): Record<string, string> {
  migrateProjectAppearanceKeys();
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return {};
    return Object.fromEntries(
      Object.entries(parsed).filter(
        (entry): entry is [string, string] =>
          typeof entry[0] === "string" && typeof entry[1] === "string",
      ),
    );
  } catch {
    return {};
  }
}

export function writeRecord(
  key: string,
  value: Record<string, string>,
): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/** Folder names carry no separator; every path key does, drive roots aside. */
function looksLikeFolderNameKey(key: string): boolean {
  return !key.includes("/") && key !== "~" && !/^[A-Za-z]:$/.test(key);
}

/**
 * Appearance used to be filed under the project's folder name, so checkouts that
 * share a name — `cortex/agentbase` and `cortex-finance/agentbase` — overwrote
 * each other's label, color, logo and mascot. Keys are full paths now; each old
 * entry moves to every remembered project that carries its name, which keeps
 * both rails looking the same until one of them is changed.
 *
 * A project we do not remember yet — evicted from recents, never pinned — cannot
 * be matched, so its entry stays under the old name and the pass is left unfinished.
 * Later launches retry until every name is claimed, which is what stops a
 * reopened project from losing its label for good.
 */
export function migrateProjectAppearanceKeys(): void {
  if (migrating) return;
  let store: Storage;
  try {
    store = localStorage;
    if (store.getItem(KEY_VERSION_KEY) === KEY_VERSION) return;
  } catch {
    return;
  }
  if (attemptedFor === store) return;
  attemptedFor = store;
  migrating = true;
  try {
    if (migrateNow()) store.setItem(KEY_VERSION_KEY, KEY_VERSION);
  } catch {
    /* quota or storage loss: the pass stays unfinished and retries next launch */
  } finally {
    migrating = false;
  }
}

/** `true` once nothing folder-name-shaped is left to claim. */
function migrateNow(): boolean {
  const byName = new Map<string, string[]>();
  for (const path of knownProjectPaths()) {
    const name = projectName(path);
    const keys = byName.get(name);
    if (keys) keys.push(projectKey(path));
    else byName.set(name, [projectKey(path)]);
  }

  let done = true;
  for (const store of APPEARANCE_KEYS) {
    const record = readRecord(store);
    const next: Record<string, string> = {};
    let changed = false;
    for (const [name, value] of Object.entries(record)) {
      const keys = byName.get(name);
      if (keys) {
        for (const key of keys) next[key] = value;
        changed = true;
        continue;
      }
      // A name nothing claims stays put, and keeps the pass unfinished.
      next[name] = value;
      done &&= !looksLikeFolderNameKey(name);
    }
    if (changed && !writeRecord(store, next)) done = false;
  }
  return done;
}
