/**
 * Keybinding facade: the table Settings renders, the stored overrides, and the
 * event resolution every surface uses. The work lives in the focused modules
 * beside this file; this entry point keeps every caller's import unchanged.
 */

export {
  KEYBINDING_COMMAND_KEYS,
  KEYBINDINGS,
  keybindingCommandLabel,
  keybindingWhenLabel,
} from "./keybindingsCatalog";

export type {
  KeybindingOverride,
  KeybindingOverrides,
} from "./keybindingsStorage";

export {
  loadKeybindingOverrides,
  subscribeKeybindings,
} from "./keybindingsStorage";

export {
  saveKeybindingOverride,
  validateKeybindingShortcut,
} from "./keybindingsValidation";

export type { ShortcutEvent } from "./keybindingsResolution";

export {
  currentKeybindings,
  filterKeybindings,
  keybindingPressed,
  keybindingShortcutLabel,
  keybindingShortcutTokens,
  matchCustomKeybinding,
  shortcutMatches,
} from "./keybindingsResolution";
