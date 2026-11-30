type Modifiers = Pick<
  KeyboardEvent,
  "metaKey" | "ctrlKey" | "altKey" | "shiftKey"
>;

const SYMBOLS: Record<string, string> = {
  Space: "Space",
  Backquote: "`",
  Backslash: "\\",
  BracketLeft: "[",
  BracketRight: "]",
  Comma: ",",
  Equal: "=",
  Minus: "-",
  Period: ".",
  Quote: "'",
  Semicolon: ";",
  Slash: "/",
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
  Enter: "Return",
  NumpadEnter: "Return",
  Tab: "Tab",
  Backspace: "Delete",
  Delete: "Delete Forward",
  Home: "Home",
  End: "End",
  PageUp: "Page Up",
  PageDown: "Page Down",
};

const KEY_CODE = /^Key[A-Z]$/;
const DIGIT_CODE = /^Digit[0-9]$/;
const FUNCTION_KEY_CODE = /^F(?:[1-9]|1[0-9]|2[0-4])$/;

function supportedCode(code: string): boolean {
  return (
    KEY_CODE.test(code) ||
    DIGIT_CODE.test(code) ||
    FUNCTION_KEY_CODE.test(code) ||
    Object.prototype.hasOwnProperty.call(SYMBOLS, code)
  );
}

const PRIMARY_MODIFIERS = ["Control", "Option"];

/** Any chord with a Ctrl or Alt modifier. */
export function isShortcut(value: string): boolean {
  const parts = value.split("+");
  const code = parts.pop();
  if (!code || !supportedCode(code)) return false;
  if (!parts.some((part) => PRIMARY_MODIFIERS.includes(part))) return false;
  return (
    parts.length > 0 &&
    parts.length <= 4 &&
    new Set(parts).size === parts.length &&
    parts.every((part) => ["Control", "Option", "Shift"].includes(part))
  );
}

const MODIFIER_ORDER = ["Control", "Option", "Shift"] as const;

const LEGACY_MODIFIERS: Record<string, string> = {
  Command: "Control",
  Meta: "Control",
};

/**
 * Pre-Linux builds recorded Super as Command/Meta. Those chords belong to
 * Ctrl now, so an old saved shortcut keeps working after the migration.
 */
export function migrateLegacyShortcut(value: string): string {
  return value
    .split("+")
    .map((part) => LEGACY_MODIFIERS[part] ?? part)
    .join("+");
}

/** Normalises modifier order so a stored chord always matches what a key press produces. */
export function canonicalShortcut(value: string): string | null {
  const migrated = migrateLegacyShortcut(value);
  if (!isShortcut(migrated)) return null;
  const parts = migrated.split("+");
  // `isShortcut` above guarantees a trailing code part.
  const code = parts.pop() ?? "";
  return [...MODIFIER_ORDER.filter((part) => parts.includes(part)), code].join(
    "+",
  );
}

export function shortcutFromKeyEvent(
  event: Pick<KeyboardEvent, "code"> & Modifiers,
): string | null {
  if (!supportedCode(event.code)) return null;
  const modifiers = [
    event.ctrlKey && "Control",
    event.altKey && "Option",
    event.shiftKey && "Shift",
  ].filter(Boolean);
  if (!event.ctrlKey && !event.altKey) return null;
  return [...modifiers, event.code].join("+");
}

function codeLabel(code: string): string {
  return code.startsWith("Key")
    ? code.slice(3)
    : code.startsWith("Digit")
      ? code.slice(5)
      : (SYMBOLS[code] ?? code);
}

export function shortcutPreview(
  modifiers: Modifiers,
  code?: string,
  key?: string,
): string {
  const prefix = [
    modifiers.ctrlKey && "Ctrl+",
    modifiers.altKey && "Alt+",
    modifiers.shiftKey && "Shift+",
  ]
    .filter(Boolean)
    .join("");
  if (!code) return prefix;
  const displayedKey = supportedCode(code)
    ? codeLabel(code)
    : key && key !== "Unidentified"
      ? key.length === 1
        ? key.toUpperCase()
        : key
      : "";
  return prefix + displayedKey;
}

/** `aria-keyshortcuts` token form: Control/Alt/Shift plus a bare key. */
export function shortcutTokens(value: string): string {
  return value
    .split("+")
    .map((part) => {
      if (part === "Option") return "Alt";
      if (part.startsWith("Key")) return part.slice(3);
      if (part.startsWith("Digit")) return part.slice(5);
      return part;
    })
    .join("+");
}

export function shortcutLabel(value: string): string {
  const parts = value.split("+");
  const code = parts.pop() ?? "Space";
  const modifiers: Record<string, string> = {
    Control: "Ctrl+",
    Option: "Alt+",
    Shift: "Shift+",
  };
  return (
    parts
      .map((part) => modifiers[part] ?? "")
      .join("") + codeLabel(code)
  );
}
