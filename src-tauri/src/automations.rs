//! Automation definitions, trigger parsing, persistence and run history.
//!
//! This file is only the facade. The surface is split by responsibility:
//! `model` owns the definitions and their stored representation, `triggers`
//! the normalization/hydration/matching, `store` the SQLite tables and run
//! history, `validation` the upsert rules, `commands` the nine Tauri entry
//! points, and `tests` pins their behavior.
//!
//! The re-exports keep the exact paths `commands::system`,
//! `session_store::migrations` and `lib.rs` already use, including the
//! companion macros that `#[tauri::command]` generates beside each function
//! for `generate_handler!`.

mod commands;
mod model;
mod store;
#[cfg(test)]
mod tests;
mod triggers;
mod validation;

pub(crate) use crate::events::AUTOMATIONS_CHANGED as CHANGED;
pub(crate) use commands::*;
#[allow(
    unused_imports,
    reason = "the facade keeps the automation wire types part of the crate interface"
)]
pub(crate) use model::{
    Automation, AutomationEventClaim, AutomationRun, AutomationTrigger, AutomationUpsert,
    DueAutomationRun,
};
pub(crate) use store::ensure_tables;
