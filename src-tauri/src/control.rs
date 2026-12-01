//! Authenticated loopback transport. App windows own execution; callers never
//! receive arbitrary Tauri command access or direct database write access.
//!
//! This file is only the facade. `model` owns grants, pending replies, active
//! turns and the host handle, `credentials` the per-checkout fallback files,
//! `scratch` the private worker directories, `permissions` the token and path
//! guards, `transport` the loopback listener, `lifecycle` the window and child
//! hooks, and `commands` the thirteen Tauri entry points. `tests` pins their
//! behavior.
//!
//! The re-exports keep the exact paths `commands::remote`, `lib.rs`,
//! `control_cli` and `harness` already use, including the companion macros
//! that `#[tauri::command]` generates beside each function for
//! `generate_handler!`.

mod commands;
mod credentials;
mod lifecycle;
mod model;
mod permissions;
mod scratch;
#[cfg(test)]
mod tests;
mod transport;

pub(crate) use commands::*;
pub(crate) use credentials::read_control_credential;
pub use lifecycle::{configure_child, window_closed};
#[allow(
    unused_imports,
    reason = "the facade keeps the control host and notes access types on the control path"
)]
pub(crate) use model::{ControlHost, NotesAccess};
pub(crate) use permissions::{comparison_path, NOTES_ACTIONS};
pub use transport::init;
