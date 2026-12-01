//! Remote SSH connections.
//!
//! This file is only the facade. `model` owns the connection target and its
//! validation, `auth` the interactive prompt/askpass bridge, `transport` the
//! OpenSSH process and remote command execution, `scripts` the bootstrap,
//! upgrade and pairing payloads, `lifecycle` the tunnel and per-machine
//! connection slots, and `tests` pins their behavior.
//!
//! The re-exports keep the exact paths `remote.rs` already uses. This module
//! exposes no Tauri commands of its own, so there is no `commands` submodule.

mod auth;
mod lifecycle;
mod model;
mod scripts;
#[cfg(test)]
mod tests;
mod transport;

pub(crate) use auth::{Job, JobView};
pub(crate) use lifecycle::{device_name, Tunnel, Tunnels};
pub(crate) use model::{validate_target, SshTarget};
pub(crate) use scripts::{bootstrap_script, pairing_script, upgrade_script};
pub(crate) use transport::{detect_platform, run_script};
