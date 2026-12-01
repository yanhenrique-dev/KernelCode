//! Snapshots of workspace changes, scoped to a session and a turn.
//!
//! This file is only the facade. `model` owns the persisted and wire types,
//! `store` the session directories and manifest lifecycle, `diff` the review
//! reconstruction, `restore` the worktree reads and writes, `util` the shared
//! path and id validation, and `commands` the Tauri entry points. `state`
//! keeps the snapshot blob/manifest serialization and `turn` the Git-backed
//! turn recordings. `tests` pins their behavior.
//!
//! The re-exports keep the exact paths `commands::sessions`, `lib.rs` and
//! `session_store` already use, including the companion macros that
//! `#[tauri::command]` generates beside each function for `generate_handler!`.

mod commands;
mod diff;
mod model;
mod restore;
mod state;
mod store;
#[cfg(test)]
mod tests;
mod turn;
mod util;

pub(crate) use commands::*;
use model::expired;
#[allow(
    unused_imports,
    reason = "the facade keeps the checkpoint error marker on the checkpoint path"
)]
pub(crate) use model::{is_expired, FileState, Manifest, SnapshotKind, CHECKPOINT_EXPIRED};
#[allow(
    unused_imports,
    reason = "the facade keeps the checkpoint wire types on the checkpoint path"
)]
pub use model::{CheckpointApplyResult, CheckpointFile, CheckpointFileDiff, CheckpointStatus};
use restore::path_contains_symlink;
pub(crate) use state::*;
pub use store::{init, CheckpointStore};
#[cfg(test)]
use util::relative_to_root;
use util::{project_root, validate_id};

#[cfg(test)]
use crate::fs::path_to_js;
#[cfg(test)]
use std::path::{Path, PathBuf};
