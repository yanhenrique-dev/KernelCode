//! Names of the Tauri events crossing the Rust ↔ webview boundary.
//!
//! The webview mirror is `src/shared/lib/tauriEvents.ts`.
//! `scripts/tauri-events.test.cjs` fails if the two maps drift apart.

pub(crate) const FS_CHANGED: &str = "kernelcode-fs-changed";
pub const NOTIFICATION_CLICK: &str = "kernelcode:notification-click";
pub(crate) const SYSTEM_RESUMED: &str = "kernelcode:resumed";
pub(crate) const AUTOMATIONS_CHANGED: &str = "kernelcode:automations-changed";
pub(crate) const REMINDERS_CHANGED: &str = "kernelcode:reminders-changed";
pub(crate) const REMINDER_OPEN: &str = "kernelcode:reminder-open";
pub(crate) const CONTROL_REQUEST: &str = "kernelcode-control-request";
pub(crate) const PTY_DATA: &str = "pty-data";
pub(crate) const PTY_EXIT: &str = "pty-exit";
pub const DISCORD_PRESENCE_STATUS: &str = "kernelcode:discord-presence-status";
pub(crate) const HARNESS_STDOUT: &str = "harness-stdout";
pub(crate) const HARNESS_STDERR: &str = "harness-stderr";
pub(crate) const HARNESS_EXIT: &str = "harness-exit";
pub(crate) const HARNESS_SSE: &str = "harness-sse";
pub(crate) const HARNESS_SSE_END: &str = "harness-sse-end";
pub(crate) const ARTIFACT_DELETED: &str = "kernelcode:artifact-deleted";
