//! Remote host connections. The renderer receives machine metadata, never the
//! saved bearer credential. Workspace requests never fall back to local calls.
//!
//! This file is only the facade. `model` owns connection state and the machine
//! metadata, `credentials` the host URL validation and atomically written
//! credential store, `transport` the JSON-RPC exchange and operation allowlist,
//! `lifecycle` the SSH setup job, and `commands` the nine Tauri entry points.
//! `tests` pins their behavior.
//!
//! The re-exports keep the exact paths `commands::remote`, `lib.rs` and
//! `remote_ssh::auth` already use, including the companion macros that
//! `#[tauri::command]` generates beside each function for `generate_handler!`.

mod commands;
mod credentials;
mod lifecycle;
mod model;
#[cfg(test)]
mod tests;
mod transport;

pub(crate) use commands::*;
pub use model::{Machine, RemoteConnections};
