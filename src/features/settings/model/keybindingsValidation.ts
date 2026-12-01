import { type Translate } from "../../../shared/lib/locale";
import { canonicalShortcut } from "./keybindingShortcut";
import {
  KEYBINDINGS,
  KEYBINDING_REBINDABLE_COMMANDS,
  keybindingCommandLabel,
} from "./keybindingsCatalog";
import {
  ACTIVATE_RANGE_COMMAND,
  DIGIT_RANGE_CODE,
  defaultShortcutsFor,
} from "./keybindingsDefaults";
import {
  loadKeybindingOverrides,
  notifyKeybindingsChanged,
  persistKeybindingOverrides,
  type KeybindingOverride,
  type KeybindingOverrides,
} from "./keybindingsStorage";
import { enTranslate } from "./translate";

/**
 * Conflict checking and the save path. Both save routes and the range row use
 * the same owner map, so no chord can be claimed twice.
 */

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

export function saveKeybindingOverride(
  command: string,
  override: KeybindingOverride,
  tr: Translate = enTranslate,
): KeybindingOverrides {
  const next = loadKeybindingOverrides();
  // The loader drops unknown commands; never persist what would be dropped.
  if (!KEYBINDING_REBINDABLE_COMMANDS.has(command))
    throw new Error(tr("settings.keybindings.error.save_failed"));
  if (override.disabled) next[command] = { disabled: true };
  else if (override.shortcut) {
    const shortcut = validateKeybindingShortcut(command, override.shortcut, tr);
    next[command] = { shortcut };
  } else delete next[command];
  try {
    persistKeybindingOverrides(next);
  } catch {
    throw new Error(tr("settings.keybindings.error.save_failed"));
  }
  notifyKeybindingsChanged();
  return next;
}
