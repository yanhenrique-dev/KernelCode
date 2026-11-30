import type { ShortcutEvent } from "./keybindings";

type FullscreenKeyEvent = ShortcutEvent & { isComposing: boolean };

/**
 * F11 with no modifier. It stays a fixed row: the shortcut grammar needs a
 * primary modifier to store a chord, so F11 can neither be rebound nor claimed
 * by another command.
 */
export function isFullscreenShortcut(event: FullscreenKeyEvent): boolean {
  if (event.isComposing) return false;
  return (
    event.code === "F11" &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.altKey &&
    !event.shiftKey
  );
}
