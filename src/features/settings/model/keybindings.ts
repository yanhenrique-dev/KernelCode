import { ALT, MOD, SHIFT } from "../../../shared/lib/shortcutKeys";
import {
  canonicalShortcut,
  shortcutFromKeyEvent,
  shortcutLabel,
  shortcutTokens,
} from "./keybindingShortcut";
import { type LocaleKey, type Translate } from "../../../shared/lib/locale";
import { removeValueStrict, writeJsonStrict } from "./storage";
import { enTranslate } from "./translate";

/**
 * Every shortcut the workspace handles: the table Settings shows, the chord
 * each command claims, and the overrides the user records.
 */

export const KEYBINDING_COMMAND_KEYS: Record<string, LocaleKey> = {
  "App: Command Palette": "settings.keybindings.cmd.app_command_palette",
  "App: Find in Files": "settings.keybindings.cmd.app_find_in_files",
  "App: Go to File": "settings.keybindings.cmd.app_go_to_file",
  "App: New Window": "settings.keybindings.cmd.app_new_window",
  "App: Open Project": "settings.keybindings.cmd.app_open_project",
  "App: Search": "settings.keybindings.cmd.app_search",
  "App: Settings": "settings.keybindings.cmd.app_settings",
  "App: Switch Model": "settings.keybindings.cmd.app_switch_model",
  "App: Toggle Mono": "settings.keybindings.cmd.app_toggle_mono",
  "App: Toggle Session Sidebar": "settings.keybindings.cmd.app_toggle_session_sidebar",
  "App: Toggle Sidebar": "settings.keybindings.cmd.app_toggle_sidebar",
  "Composer: Toggle Workspace": "settings.keybindings.cmd.composer_toggle_workspace",
  "Editor: Find": "settings.keybindings.cmd.editor_find",
  "Editor: Replace": "settings.keybindings.cmd.editor_replace",
  "Pane: Close": "settings.keybindings.cmd.pane_close",
  "Pane: Focus Down": "settings.keybindings.cmd.pane_focus_down",
  "Pane: Focus Left": "settings.keybindings.cmd.pane_focus_left",
  "Pane: Focus Right": "settings.keybindings.cmd.pane_focus_right",
  "Pane: Focus Up": "settings.keybindings.cmd.pane_focus_up",
  "Pane: Split Down": "settings.keybindings.cmd.pane_split_down",
  "Pane: Split Right": "settings.keybindings.cmd.pane_split_right",
  "Project: Next": "settings.keybindings.cmd.project_next",
  "Project: Previous": "settings.keybindings.cmd.project_previous",
  "Session: Archive": "settings.keybindings.cmd.session_archive",
  "Session: Next": "settings.keybindings.cmd.session_next",
  "Session: Next in Current Tab": "settings.keybindings.cmd.session_next_in_current_tab",
  "Session: Previous": "settings.keybindings.cmd.session_previous",
  "Session: Previous in Current Tab": "settings.keybindings.cmd.session_previous_in_current_tab",
  "Session: Stop": "settings.keybindings.cmd.session_stop",
  "Tab: Activate 1–8": "settings.keybindings.cmd.tab_activate_range",
  "Tab: Activate Last": "settings.keybindings.cmd.tab_activate_last",
  "Tab: Back": "settings.keybindings.cmd.tab_back",
  "Tab: Close All": "settings.keybindings.cmd.tab_close_all",
  "Tab: Close Others": "settings.keybindings.cmd.tab_close_others",
  "Tab: Cycle Next": "settings.keybindings.cmd.tab_cycle_next",
  "Tab: Cycle Previous": "settings.keybindings.cmd.tab_cycle_previous",
  "Tab: Forward": "settings.keybindings.cmd.tab_forward",
  "Tab: New": "settings.keybindings.cmd.tab_new",
  "Tab: Next": "settings.keybindings.cmd.tab_next",
  "Tab: Previous": "settings.keybindings.cmd.tab_previous",
  "Terminal: New": "settings.keybindings.cmd.terminal_new",
  "Terminal: New Tab": "settings.keybindings.cmd.terminal_new_tab",
  "Terminal: Toggle Dock": "settings.keybindings.cmd.terminal_toggle_dock",
  "View: Reload": "settings.keybindings.cmd.view_reload",
  "View: Reset Zoom": "settings.keybindings.cmd.view_reset_zoom",
  "View: Toggle Fullscreen": "settings.keybindings.cmd.view_toggle_fullscreen",
  "View: Zoom In": "settings.keybindings.cmd.view_zoom_in",
  "View: Zoom Out": "settings.keybindings.cmd.view_zoom_out",
};

/**
 * The "when" column reads as prose for a few commands and as a guard
 * expression for the rest. Prose has a translation; a guard stays as it is.
 */
const KEYBINDING_WHEN_KEYS: Record<string, LocaleKey> = {
  Always: "settings.keybindings.when.always",
  "Session open": "settings.keybindings.when.session_open",
  "sessionFocus && !overlay": "settings.keybindings.when.session_focus",
  "sessionBusy && !terminalFocus": "settings.keybindings.when.session_busy",
  "!overlay && (!textFocus || emptyComposer)":
    "settings.keybindings.when.browsing",
  "!editorFocus": "settings.keybindings.when.outside_editor",
  editorFocus: "settings.keybindings.when.editor_focus",
  "Draft session composer": "settings.keybindings.when.composer",
  "Project with a mono": "settings.keybindings.when.project_mono",
};

/** The command as the table shows it, in the current language. */
export function keybindingCommandLabel(
  command: string,
  tr: Translate = enTranslate,
): string {
  const key = KEYBINDING_COMMAND_KEYS[command];
  return key ? tr(key) : command;
}

/** The "when" column as the table shows it. */
export function keybindingWhenLabel(
  when: string,
  tr: Translate = enTranslate,
): string {
  const key = KEYBINDING_WHEN_KEYS[when];
  return key ? tr(key) : when;
}

const CTRL = "Ctrl+";

type KeybindingRow = {
  command: string;
  keys: string;
  when: string;
  fixed?: true;
};

/**
 * Mirrors the bindings we actually handle: the native menu accelerators in
 * `src-tauri/src/menu.rs`, `tabCommand`, the window key handler in App, and
 * focused surface handlers such as the draft composer workspace toggle.
 */
export const KEYBINDINGS: KeybindingRow[] = [
  { command: "App: Settings", keys: `${MOD},`, when: "Always" },
  { command: "App: Search", keys: `${MOD}K`, when: "Always" },
  { command: "App: Go to File", keys: `${MOD}P`, when: "Always" },
  { command: "App: Command Palette", keys: `${MOD}${SHIFT}P`, when: "Always" },
  { command: "App: Find in Files", keys: `${MOD}${SHIFT}F`, when: "Always" },
  { command: "App: Open Project", keys: `${MOD}O`, when: "Always" },
  { command: "App: New Window", keys: `${MOD}${SHIFT}N`, when: "Always" },
  { command: "App: Toggle Sidebar", keys: `${MOD}B`, when: "Always" },
  {
    command: "App: Toggle Session Sidebar",
    keys: `${MOD}${SHIFT}B`,
    when: "Always",
  },
  { command: "App: Switch Model", keys: `${MOD}.`, when: "Always" },
  { command: "App: Toggle Mono", keys: `${MOD}I`, when: "Project with a mono" },
  {
    command: "Composer: Toggle Workspace",
    keys: `${MOD}${SHIFT}G`,
    when: "Draft session composer",
  },
  { command: "View: Reload", keys: `${MOD}${SHIFT}R`, when: "Always" },
  { command: "View: Zoom In", keys: `${MOD}=`, when: "Always" },
  { command: "View: Zoom Out", keys: `${MOD}-`, when: "Always" },
  { command: "View: Reset Zoom", keys: `${MOD}0`, when: "Always" },
  // Fixed like Escape: F11 has no primary modifier, so the stored-chord
  // grammar cannot express it as a rebindable shortcut.
  {
    command: "View: Toggle Fullscreen",
    keys: "F11",
    when: "Always",
    fixed: true,
  },
  { command: "Tab: New", keys: `${MOD}T`, when: "Always" },
  { command: "Tab: Close Others", keys: `${MOD}${ALT}T`, when: "Always" },
  { command: "Tab: Close All", keys: `${MOD}${SHIFT}W`, when: "Always" },
  { command: "Tab: Next", keys: `${MOD}${SHIFT}]`, when: "Always" },
  { command: "Tab: Previous", keys: `${MOD}${SHIFT}[`, when: "Always" },
  { command: "Tab: Cycle Next", keys: `${CTRL}Tab`, when: "Always" },
  {
    command: "Tab: Cycle Previous",
    keys: `${CTRL}${SHIFT}Tab`,
    when: "Always",
  },
  { command: "Tab: Back", keys: `${MOD}[`, when: "Always" },
  { command: "Tab: Forward", keys: `${MOD}]`, when: "Always" },
  {
    command: "Tab: Activate 1–8",
    keys: `${MOD}1 … ${MOD}8`,
    when: "Always",
    // The stored-chord grammar can hold one chord, not a range. Rebindable,
    // recording one digit would silently leave the other seven on defaults.
    fixed: true,
  },
  { command: "Tab: Activate Last", keys: `${MOD}9`, when: "Always" },
  {
    command: "Session: Archive",
    keys: `${MOD}${SHIFT}A`,
    when: "sessionFocus && !overlay",
  },
  {
    command: "Session: Stop",
    keys: "Esc",
    when: "sessionBusy && !terminalFocus",
    fixed: true,
  },
  {
    command: "Session: Previous",
    keys: `${MOD}${SHIFT}↑`,
    when: "!overlay && (!textFocus || emptyComposer)",
  },
  {
    command: "Session: Next",
    keys: `${MOD}${SHIFT}↓`,
    when: "!overlay && (!textFocus || emptyComposer)",
  },
  {
    command: "Session: Previous in Current Tab",
    keys: `${MOD}↑`,
    when: "!overlay && (!textFocus || emptyComposer)",
  },
  {
    command: "Session: Next in Current Tab",
    keys: `${MOD}↓`,
    when: "!overlay && (!textFocus || emptyComposer)",
  },
  {
    command: "Project: Previous",
    keys: `${MOD}${SHIFT}←`,
    when: "!overlay && (!textFocus || emptyComposer)",
  },
  {
    command: "Project: Next",
    keys: `${MOD}${SHIFT}→`,
    when: "!overlay && (!textFocus || emptyComposer)",
  },
  { command: "Pane: Close", keys: `${MOD}W`, when: "Always" },
  { command: "Pane: Split Right", keys: `${MOD}D`, when: "!editorFocus" },
  {
    command: "Pane: Split Down",
    keys: `${MOD}${SHIFT}D`,
    when: "!editorFocus",
  },
  { command: "Pane: Focus Left", keys: `${MOD}${ALT}←`, when: "Always" },
  { command: "Pane: Focus Right", keys: `${MOD}${ALT}→`, when: "Always" },
  { command: "Pane: Focus Up", keys: `${MOD}${ALT}↑`, when: "Always" },
  { command: "Pane: Focus Down", keys: `${MOD}${ALT}↓`, when: "Always" },
  { command: "Terminal: New", keys: `${MOD}\``, when: "Always" },
  { command: "Terminal: New Tab", keys: `${MOD}${SHIFT}\``, when: "Always" },
  { command: "Terminal: Toggle Dock", keys: `${MOD}J`, when: "Always" },
  { command: "Editor: Find", keys: `${MOD}F`, when: "editorFocus" },
  { command: "Editor: Replace", keys: `${MOD}${ALT}F`, when: "editorFocus" },
];

const KEYBINDING_OVERRIDES_KEY = "kernelcode.keybindingOverrides";
const KEYBINDINGS_CHANGE_EVENT = "kernelcode:keybindings-change";

export type KeybindingOverride = {
  disabled?: boolean;
  shortcut?: string;
};

export type KeybindingOverrides = Record<string, KeybindingOverride>;

const VALID_COMMANDS = new Set(
  KEYBINDINGS.filter((row) => !row.fixed).map((row) => row.command),
);

const KEY_CODES: Record<string, string> = {
  " ": "Space",
  Enter: "Enter",
  Space: "Space",
  Tab: "Tab",
  "`": "Backquote",
  "[": "BracketLeft",
  "]": "BracketRight",
  ",": "Comma",
  ".": "Period",
  "+": "Equal",
  "=": "Equal",
  "-": "Minus",
  "\\": "Backslash",
  "↑": "ArrowUp",
  "↓": "ArrowDown",
  "←": "ArrowLeft",
  "→": "ArrowRight",
};

const DISPLAY_MODIFIERS: [string, string][] = [
  ["Ctrl+", "Control"],
  ["Alt+", "Option"],
  ["Shift+", "Shift"],
];

const ACTIVATE_RANGE_COMMAND = "Tab: Activate 1–8";

const DIGIT_RANGE_CODE = /Digit[1-8]$/;
const LETTER_CODE = /^[A-Za-z]$/;
const NUMBER_CODE = /^[0-9]$/;
const FUNCTION_KEY_CODE = /^F(?:[1-9]|1[0-9]|2[0-4])$/;

/**
 * Every chord a command owns by default, in stored form. Grouped rows expand
 * to one chord per key so a rebind can never shadow a working shortcut.
 */
function defaultShortcutsFor(command: string): string[] {
  const row = KEYBINDINGS.find((entry) => entry.command === command);
  if (!row) return [];
  let rest = row.keys;
  const modifiers: string[] = [];
  for (const [display, modifier] of DISPLAY_MODIFIERS) {
    if (rest.startsWith(display)) {
      modifiers.push(modifier);
      rest = rest.slice(display.length);
    }
  }
  const chords = (code: string) => {
    const value = canonicalShortcut(
      modifiers.length ? [...modifiers, code].join("+") : code,
    );
    return value ? [value] : [];
  };
  if (row.keys.includes("…")) {
    return [1, 2, 3, 4, 5, 6, 7, 8].flatMap((digit) => chords(`Digit${digit}`));
  }
  if (LETTER_CODE.test(rest)) return chords(`Key${rest.toUpperCase()}`);
  if (NUMBER_CODE.test(rest)) return chords(`Digit${rest}`);
  if (KEY_CODES[rest]) return chords(KEY_CODES[rest]);
  if (FUNCTION_KEY_CODE.test(rest)) return chords(rest);
  return [];
}

/** Chord to owning command, covering defaults and live overrides. */
function shortcutOwners(): Map<string, string> {
  const owners = new Map<string, string>();
  for (const row of KEYBINDINGS) {
    for (const chord of defaultShortcutsFor(row.command))
      owners.set(chord, row.command);
  }
  for (const [command, override] of Object.entries(loadKeybindingOverrides())) {
    if (override.shortcut) owners.set(override.shortcut, command);
  }
  return owners;
}

function validateShortcut(
  command: string,
  shortcut: string,
  tr: Translate = enTranslate,
): string {
  const canonical = canonicalShortcut(shortcut);
  if (!canonical) throw new Error(tr("settings.keybindings.error.invalid"));
  if (command === ACTIVATE_RANGE_COMMAND && !DIGIT_RANGE_CODE.test(canonical)) {
    throw new Error(tr("settings.keybindings.error.range"));
  }
  return canonical;
}

/** Shared by both save paths so no chord can be claimed twice. */
export function validateKeybindingShortcut(
  command: string,
  shortcut: string,
  tr: Translate = enTranslate,
): string {
  const canonical = validateShortcut(command, shortcut, tr);
  const owner = shortcutOwners().get(canonical);
  if (owner && owner !== command) {
    throw new Error(
      tr("settings.keybindings.error.conflict", {
        command: keybindingCommandLabel(owner, tr),
      }),
    );
  }
  return canonical;
}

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
    if (!VALID_COMMANDS.has(command) || !entry || typeof entry !== "object")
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

export function saveKeybindingOverride(
  command: string,
  override: KeybindingOverride,
  tr: Translate = enTranslate,
): KeybindingOverrides {
  const next = loadKeybindingOverrides();
  // The loader drops unknown commands; never persist what would be dropped.
  if (!VALID_COMMANDS.has(command))
    throw new Error(tr("settings.keybindings.error.save_failed"));
  if (override.disabled) next[command] = { disabled: true };
  else if (override.shortcut) {
    const shortcut = validateKeybindingShortcut(command, override.shortcut, tr);
    next[command] = { shortcut };
  } else delete next[command];
  try {
    if (Object.keys(next).length) {
      writeJsonStrict(KEYBINDING_OVERRIDES_KEY, next);
    } else {
      removeValueStrict(KEYBINDING_OVERRIDES_KEY);
    }
  } catch {
    throw new Error(tr("settings.keybindings.error.save_failed"));
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(KEYBINDINGS_CHANGE_EVENT));
  }
  return next;
}

export type ShortcutEvent = Pick<KeyboardEvent, "code"> &
  Pick<KeyboardEvent, "metaKey" | "ctrlKey" | "altKey" | "shiftKey">;

export function shortcutMatches(
  shortcut: string,
  event: ShortcutEvent,
): boolean {
  // Copy the fields: real keyboard events expose modifiers as prototype
  // accessors, so spreading the event would silently drop all of them.
  return (
    shortcutFromKeyEvent({
      code: event.code,
      metaKey: event.metaKey,
      ctrlKey: event.ctrlKey,
      altKey: event.altKey,
      shiftKey: event.shiftKey,
    }) === shortcut
  );
}

export function matchCustomKeybinding(event: ShortcutEvent): string | null {
  for (const [command, override] of Object.entries(loadKeybindingOverrides())) {
    if (override.shortcut && shortcutMatches(override.shortcut, event)) {
      return command;
    }
  }
  return null;
}

export function keybindingPressed(
  command: string,
  event: ShortcutEvent,
  defaultMatch: boolean,
): boolean {
  const override = loadKeybindingOverrides()[command];
  if (override?.disabled) return false;
  if (override?.shortcut) return shortcutMatches(override.shortcut, event);
  return defaultMatch;
}

export function keybindingShortcutLabel(
  command: string,
  fallback: string,
): string | null {
  const override = loadKeybindingOverrides()[command];
  if (override?.disabled) return null;
  return override?.shortcut
    ? shortcutLabel(override.shortcut)
    : fallback;
}

export function keybindingShortcutTokens(
  command: string,
  fallback: string,
): string | null {
  const override = loadKeybindingOverrides()[command];
  if (override?.disabled) return null;
  return override?.shortcut ? shortcutTokens(override.shortcut) : fallback;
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

export function currentKeybindings(
  tr: Translate = enTranslate,
  overrides: KeybindingOverrides = loadKeybindingOverrides(),
): KeybindingRow[] {
  return KEYBINDINGS.map((row) => {
    const override = overrides[row.command];
    return {
      ...row,
      keys: override?.disabled
        ? tr("settings.mcp.status.disabled")
        : override?.shortcut
          ? shortcutLabel(override.shortcut)
          : row.keys,
    };
  });
}

export function filterKeybindings(
  rows: KeybindingRow[],
  query: string,
  tr: Translate = enTranslate,
): KeybindingRow[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return rows;
  return rows.filter(
    (row) =>
      row.command.toLowerCase().includes(needle) ||
      // The table shows the translated command, so the filter has to match
      // that text too: "Ajustes" finds "App: Settings" in Portuguese.
      keybindingCommandLabel(row.command, tr).toLowerCase().includes(needle) ||
      row.keys.toLowerCase().includes(needle) ||
      row.when.toLowerCase().includes(needle) ||
      keybindingWhenLabel(row.when, tr).toLowerCase().includes(needle),
  );
}
