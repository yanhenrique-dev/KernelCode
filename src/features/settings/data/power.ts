import { invokeCommand } from "../../../platform/tauri/commands";
import { invoke } from "../../../platform/tauri/invoke";

/**
 * Runtime switch read by the Rust side. Unlike the WebKit switches, this one
 * needs no restart: the inhibitor follows the live turn list.
 */
export type PowerPrefs = {
  preventSleepDuringTurns: boolean;
};

// Keep in sync with PowerPrefs::default() in src-tauri/src/power.rs
// (pinned by its defaults test).
export const POWER_DEFAULT: PowerPrefs = {
  preventSleepDuringTurns: false,
};

export function loadPowerPrefs(): Promise<PowerPrefs> {
  return invoke<PowerPrefs>("power_prefs");
}

export function savePowerPrefs(
  prefs: PowerPrefs,
  expected: PowerPrefs,
): Promise<void> {
  return invokeCommand("set_power_prefs", { prefs, expected });
}

/**
 * Replaces this window's live turns; Rust holds the inhibitor while any
 * session id is here. Sends are serialized so a slow host cannot apply an
 * older set after a newer one, and ids are normalized so repeated updates
 * stay idempotent.
 */
let activeTurnsQueue: Promise<void> = Promise.resolve();

export function setActiveTurns(sessionIds: readonly string[]): Promise<void> {
  const normalized = [...new Set(sessionIds)].sort();
  const send = activeTurnsQueue
    .catch(() => undefined)
    .then(() => invokeCommand("set_active_turns", { sessionIds: normalized }));
  activeTurnsQueue = send.catch(() => undefined);
  return send;
}
