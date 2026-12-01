//! Reminders for saved conversations.
//!
//! This file is only the facade. `model` owns the wire types and delivery
//! rules, `storage` the SQLite persistence and due-item claiming, `runtime`
//! the service state, poll loop and window hand-off, `commands` the Tauri
//! entry points, and `tests` pins their behavior.
//!
//! The re-exports keep the paths `lib.rs`, `commands::system`,
//! `session_store::migrations`, `notifications` and `power` already use,
//! including the companion macros that `#[tauri::command]` generates beside
//! each function for `generate_handler!`.

mod commands;
mod model;
mod runtime;
mod storage;
#[cfg(test)]
mod tests;

pub(crate) use crate::events::{REMINDERS_CHANGED as CHANGED, REMINDER_OPEN as OPEN};
pub(crate) const NOTIFICATION_PREFIX: &str = "reminder:";

pub(crate) use commands::*;
#[allow(
    unused_imports,
    reason = "the facade keeps the reminder wire and rule types on the module path"
)]
pub(crate) use model::{DeliveryPreferences, OpenReminder, ProjectDeliveryRule, Reminder};
#[allow(
    unused_imports,
    reason = "the facade keeps the reminder service state on the module path"
)]
pub(crate) use runtime::ReminderService;
pub(crate) use runtime::{init, open_from_notification, wake};
pub(crate) use storage::ensure_table;
