//! MCP server configuration and discovery.
//!
//! This file is only the facade. `model` owns the discovered-server shape,
//! `config` the server input contract and the OpenCode file selection,
//! `config_edit` the comment-preserving JSON/JSONC writer, `discovery` the user
//! and project config scan, and `commands` the two Tauri entry points. `tests`
//! pins their behavior.
//!
//! The re-exports keep the exact paths `commands::harness` and `lib.rs` already
//! use, including the companion macros that `#[tauri::command]` generates
//! beside each function for `generate_handler!`.

mod commands;
mod config;
mod config_edit;
mod discovery;
mod model;
#[cfg(test)]
mod tests;

pub(crate) use commands::*;
#[allow(
    unused_imports,
    reason = "the facade keeps the discovered-server type on the MCP path"
)]
pub(crate) use model::McpConnection;
