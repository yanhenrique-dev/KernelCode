/** Names of the Tauri events crossing the Rust ↔ webview boundary.
 *
 * Rust owns the mirror in `src-tauri/src/events.rs`; `scripts/tauri-events.test.cjs`
 * fails if the two maps drift apart.
 */
export const TAURI_EVENTS = {
  FS_CHANGED: "kernelcode-fs-changed",
  NOTIFICATION_CLICK: "kernelcode:notification-click",
  SYSTEM_RESUMED: "kernelcode:resumed",
  AUTOMATIONS_CHANGED: "kernelcode:automations-changed",
  REMINDERS_CHANGED: "kernelcode:reminders-changed",
  REMINDER_OPEN: "kernelcode:reminder-open",
  CONTROL_REQUEST: "kernelcode-control-request",
  PTY_DATA: "pty-data",
  PTY_EXIT: "pty-exit",
  DISCORD_PRESENCE_STATUS: "kernelcode:discord-presence-status",
  HARNESS_STDOUT: "harness-stdout",
  HARNESS_STDERR: "harness-stderr",
  HARNESS_EXIT: "harness-exit",
  HARNESS_SSE: "harness-sse",
  HARNESS_SSE_END: "harness-sse-end",
  ARTIFACT_DELETED: "kernelcode:artifact-deleted",
} as const;

export const SYSTEM_RESUMED_EVENT = TAURI_EVENTS.SYSTEM_RESUMED;
export const ARTIFACT_DELETED_EVENT = TAURI_EVENTS.ARTIFACT_DELETED;
export const AUTOMATIONS_CHANGED = TAURI_EVENTS.AUTOMATIONS_CHANGED;
export const REMINDERS_CHANGED = TAURI_EVENTS.REMINDERS_CHANGED;
export const REMINDER_OPEN = TAURI_EVENTS.REMINDER_OPEN;
export const NOTIFICATION_CLICK_EVENT = TAURI_EVENTS.NOTIFICATION_CLICK;
export const DISCORD_PRESENCE_STATUS_EVENT =
  TAURI_EVENTS.DISCORD_PRESENCE_STATUS;
