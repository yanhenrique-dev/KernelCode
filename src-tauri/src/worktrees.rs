//! Worktree discovery and lifecycle.
//!
//! This file is only the facade. The surface is split by responsibility:
//! `model` owns the worktree types, Git plumbing and status queries, `create`
//! the branch validation and checkout creation, `seeded` the orchestration
//! checkouts seeded from the lead checkout, `removal` the removal preflight and
//! Git operation, `sessions` the session detachment journal and recovery,
//! `commands` the eight Tauri entry points, and `tests` pins their behavior.
//!
//! The re-exports keep the exact paths `commands::source_control` and `lib.rs`
//! already use, including the companion macros that `#[tauri::command]`
//! generates beside each function for `generate_handler!`.

mod commands;
mod create;
mod model;
mod removal;
mod seeded;
mod sessions;
#[cfg(test)]
mod tests;

pub(crate) use commands::*;
pub(crate) use model::contains_working_dir;
#[allow(
    unused_imports,
    reason = "the facade keeps the worktree types part of the crate interface"
)]
pub(crate) use model::{Worktree, Worktrees};
pub(crate) use sessions::reconcile_removals;
#[allow(
    unused_imports,
    reason = "the facade keeps the worktree removal type part of the crate interface"
)]
pub(crate) use sessions::WorktreeRemoval;
