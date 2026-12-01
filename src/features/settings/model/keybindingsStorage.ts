import { canonicalShortcut } from "./keybindingShortcut";
import { KEYBINDING_REBINDABLE_COMMANDS } from "./keybindingsCatalog";
import { removeValueStrict, writeJsonStrict } from "./storage";

/**
 * Reading and writing the recorded overrides. The loader drops anything the
 * saver would not accept, so a stale command or an unparseable chord cannot
 * keep claiming a key.
 */

const KEYBINDING_OVERRIDES_KEY = "kernelcode.keybindingOverrides";
const KEYBINDINGS_CHANGE_EVENT = "kernelcode:keybindings-change";

export type KeybindingOverride = {
  disabled?: boolean;
  shortcut?: string;
};

export type KeybindingOverrides = Record<string, KeybindingOverride>;

let cacheStorage: Storage | null = null;
let cacheRaw: string | null = null;
let cacheValue: KeybindingOverrides = {};

function parseKeybindingOverrides(raw: string | null): KeybindingOverrides {
  const value: unknown = JSON.parse(raw ?? "{}");
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const next: KeybindingOverrides = {};
  for (const [command, entry] of Object.entries(
    value as Record<string, unknown>,
  )) {
    if (
      !KEYBINDING_REBINDABLE_COMMANDS.has(command) ||
      !entry ||
      typeof entry !== "object"
    )
      continue;
    const override = entry as { disabled?: unknown; shortcut?: unknown };
    const disabled = override.disabled === true;
    const shortcut =
      typeof override.shortcut === "string"
        ? (canonicalShortcut(override.shortcut) ?? undefined)
        : undefined;
    if (shortcut) next[command] = { shortcut };
    else if (disabled) next[command] = { disabled: true };
  }
  return next;
}

/** Cached per raw value: this runs several times on every keydown. Returns a fresh object. */
export function loadKeybindingOverrides(): KeybindingOverrides {
  try {
    const storage = localStorage;
    const raw = storage.getItem(KEYBINDING_OVERRIDES_KEY);
    if (cacheStorage === storage && cacheRaw === raw) return { ...cacheValue };
    const next = parseKeybindingOverrides(raw);
    cacheStorage = storage;
    cacheRaw = raw;
    cacheValue = next;
    return { ...next };
  } catch {
    return {};
  }
}

/** Write the validated overrides; a storage failure reaches the save path. */
export function persistKeybindingOverrides(next: KeybindingOverrides): void {
  if (Object.keys(next).length) {
    writeJsonStrict(KEYBINDING_OVERRIDES_KEY, next);
  } else {
    removeValueStrict(KEYBINDING_OVERRIDES_KEY);
  }
}

/** Tell every listener the table changed. */
export function notifyKeybindingsChanged(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(KEYBINDINGS_CHANGE_EVENT));
  }
}

export function subscribeKeybindings(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const onStorage = (event: StorageEvent) => {
    if (event.key === KEYBINDING_OVERRIDES_KEY) onStoreChange();
  };
  window.addEventListener(KEYBINDINGS_CHANGE_EVENT, onStoreChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(KEYBINDINGS_CHANGE_EVENT, onStoreChange);
    window.removeEventListener("storage", onStorage);
  };
}
