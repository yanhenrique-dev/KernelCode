//! PTY terminal hosting.
//!
//! This file is only the facade. The surface is split by responsibility:
//! `model` owns the live session map and event payloads, `shell` picks the
//! login shell and working directory, `fd` owns pty allocation and descriptor
//! guards, `signals` handles process-group hangup and escalation, `io` the
//! coalesced reader and bounded writer queue, `labels` the foreground-process
//! title, `spawn` the fork and its threads, `commands` the five Tauri entry
//! points, and `tests` pins their behavior.
//!
//! The re-exports keep the exact paths `lib.rs`, `window.rs`,
//! `commands::terminal` and `worktrees` already use, including the companion
//! macros that `#[tauri::command]` generates beside each function for
//! `generate_handler!`.

mod commands;
mod fd;
mod io;
mod labels;
mod model;
mod shell;
mod signals;
mod spawn;
#[cfg(all(test, unix))]
mod tests;

pub(crate) use commands::*;
pub use model::PtyHost;
#[allow(
    unused_imports,
    reason = "the facade keeps the status payload on the pty path like the original module"
)]
pub(crate) use model::PtyStatus;
