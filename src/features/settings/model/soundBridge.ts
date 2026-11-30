/**
 * The native calls the sound model needs. Kept apart from `sounds.ts`: that
 * module is imported by notifications, sessions, inbox and Monos, and a
 * bridge import there would make every one of those consumers a bridge
 * consumer too.
 */
import { invoke } from "../../../platform/tauri/invoke";
import { getCurrentWindow } from "../../../platform/tauri/window";

export function playCueNative(cue: string, volume: number): Promise<unknown> {
  return invoke("play_cue", { cue, volume });
}

/** Sounds are owned by the main window; secondary windows stay silent. */
export function isPrimarySoundWindow(): boolean {
  try {
    return getCurrentWindow().label === "main";
  } catch {
    // A browser/dev runtime has no Tauri window; keep sounds working there.
    return true;
  }
}
