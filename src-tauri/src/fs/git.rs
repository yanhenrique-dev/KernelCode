//! Git commands and the parsers behind the diff, history and sync views.
//!
//! This file is only the facade. The surface is split by responsibility:
//! `listing` owns the workspace file listings, `info` the cached repository
//! label, `staging` the index mutations, `selection` the selected-file
//! validation and temporary-index context, `commit` the commit entry points,
//! `sync` push/pull/range context, `branch` branch and checkout operations,
//! `remote` remote/default-branch discovery, `process` the shared subprocess
//! plumbing, `diff` and `history` the change and log views, `commands` the
//! Tauri entry points, and `tests` pins their behavior.
//!
//! The re-exports keep the exact paths `fs/mod.rs`, `commands::source_control`
//! and `lib.rs` already use, including the companion macros that
//! `#[tauri::command]` generates beside each function for `generate_handler!`.

use crate::error::{AppError, AppResult};
use serde::Serialize;

use super::{expand_home, path_to_js, resolve_repo_path, MAX_TEXT_FILE_BYTES};

mod branch;
mod commands;
mod commit;
mod diff;
mod history;
mod info;
mod listing;
mod process;
mod remote;
mod selection;
mod staging;
mod sync;
#[cfg(test)]
mod tests;

pub(crate) use branch::*;
pub use commands::*;
pub(crate) use commit::*;
pub(crate) use diff::*;
pub(crate) use history::*;
pub(crate) use info::*;
pub(crate) use listing::*;
pub(crate) use process::*;
pub(crate) use remote::*;
pub(crate) use selection::*;
pub(crate) use staging::*;
pub(crate) use sync::*;

/// Sync counters shared by the diff index and change views. Defined here so
/// the sibling `diff` module can keep reading the fields of the value its
/// facade re-exports.
#[derive(Default)]
pub(crate) struct GitSync {
    remote: Option<String>,
    upstream: Option<String>,
    default_branch: Option<String>,
    ahead: i64,
    behind: i64,
    ahead_of_default: i64,
    head_pushed: bool,
}
