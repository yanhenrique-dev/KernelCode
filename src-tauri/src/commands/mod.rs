//! Tauri command registry, grouped by domain for review and audit.
//!
//! The domain facades intentionally re-export whole source modules with
//! `pub(crate) use …::*`: `tauri::generate_handler!` rewrites the last segment
//! of each registered path to `__cmd__<command>`, so the hidden wrapper
//! generated beside the command must be reachable through the same path.
//! Replacing the globs with explicit lists of just the command functions would
//! leave those rewritten paths unresolved.

pub(crate) mod files;
pub(crate) mod harness;
pub(crate) mod remote;
pub(crate) mod sessions;
pub(crate) mod source_control;
pub(crate) mod system;
pub(crate) mod terminal;
