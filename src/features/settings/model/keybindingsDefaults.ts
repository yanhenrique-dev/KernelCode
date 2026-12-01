import { canonicalShortcut } from "./keybindingShortcut";
import { KEYBINDINGS } from "./keybindingsCatalog";

/**
 * Turning a table row into the stored chords it owns. Grouped rows expand to
 * one chord per key, so a rebind can never shadow a working shortcut.
 */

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

export const ACTIVATE_RANGE_COMMAND = "Tab: Activate 1–8";

export const DIGIT_RANGE_CODE = /Digit[1-8]$/;
const LETTER_CODE = /^[A-Za-z]$/;
const NUMBER_CODE = /^[0-9]$/;
const FUNCTION_KEY_CODE = /^F(?:[1-9]|1[0-9]|2[0-4])$/;

/** Every chord a command owns by default, in stored form. */
export function defaultShortcutsFor(command: string): string[] {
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
