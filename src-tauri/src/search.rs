//! Project search over a directory, preferring the Git index when available.
//!
//! This file is only the facade. The surface is split by responsibility:
//! `model` owns the wire types and hard limits, `cache` the per-root/search-id
//! cancellation registry, `paths` the include/exclude globs, `matcher` the
//! literal/whole-word column logic, `git` the `git grep -z` engine, `scan` the
//! filesystem fallback, `engine` the selection between them, `commands` the two
//! Tauri entry points, and `tests` pins their behavior.
//!
//! The re-exports keep the exact paths `commands::sessions` and `lib.rs` already
//! use, including the companion macros that `#[tauri::command]` generates beside
//! each function for `generate_handler!`.

mod cache;
mod commands;
mod engine;
mod git;
mod matcher;
mod model;
mod paths;
mod scan;
#[cfg(test)]
mod tests;

pub(crate) use commands::*;
#[allow(
    unused_imports,
    reason = "the facade keeps the search wire types part of the crate interface"
)]
pub use model::{SearchMatch, SearchOptions, SearchResult};
