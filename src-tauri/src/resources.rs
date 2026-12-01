//! Process and system resource monitoring.
//!
//! This file is only the facade. `model` owns the IPC and internal process
//! types, `metrics` the Linux CPU/memory reads, `procfs` the `/proc` parsing
//! and snapshot, `ownership` the ancestry and consumer grouping rules,
//! `commands` the four Tauri entry points and the explicit stop path, and
//! `tests` pins their behavior.
//!
//! The re-exports keep the exact paths `commands::system`, `harness` and
//! `lib.rs` already use, including the companion macros that
//! `#[tauri::command]` generates beside each function for `generate_handler!`.

mod commands;
mod metrics;
mod model;
mod ownership;
mod procfs;
#[cfg(test)]
mod tests;

pub(crate) use commands::*;
#[allow(
    unused_imports,
    reason = "the facade keeps the resource wire types part of the crate interface"
)]
pub(crate) use model::{
    OwnedProcess, ProcessRoot, ResourceConsumer, ResourceConsumers, ResourceUsage,
};
pub(crate) use procfs::identity;
