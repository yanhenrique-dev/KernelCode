import { type Translate } from "../../../shared/lib/locale";
import {
  shortcutFromKeyEvent,
  shortcutLabel,
  shortcutTokens,
} from "./keybindingShortcut";
import {
  KEYBINDINGS,
  keybindingCommandLabel,
  keybindingWhenLabel,
  type KeybindingRow,
} from "./keybindingsCatalog";
import { loadKeybindingOverrides } from "./keybindingsStorage";
import { enTranslate } from "./translate";

/**
 * Resolving a keydown against the recorded overrides, plus the display
 * helpers Settings uses for the current table.
 */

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
  return override?.shortcut ? shortcutLabel(override.shortcut) : fallback;
}

export function keybindingShortcutTokens(
  command: string,
  fallback: string,
): string | null {
  const override = loadKeybindingOverrides()[command];
  if (override?.disabled) return null;
  return override?.shortcut ? shortcutTokens(override.shortcut) : fallback;
}

export function currentKeybindings(
  tr: Translate = enTranslate,
  overrides = loadKeybindingOverrides(),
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
