//! Discord Rich Presence over the local IPC socket.
//!
//! Discord exposes a local socket (discord-ipc-N) that speaks a tiny framed
//! JSON protocol: an opcode and a length in little endian, then the payload.
//! The frontend decides what may be shared; this module only validates the
//! strings, coalesces updates and keeps the connection alive.
//!
//! This file is only the facade. `activity` owns the wire models and the
//! validation, `protocol` the framing and payloads, `state` the shared state
//! and the handle managed by Tauri, `transport` the local socket and its
//! replies, `worker` the coalescing/heartbeat/reconnect loop, `commands` the
//! two Tauri entry points, and `tests` pins their behavior.

mod activity;
mod commands;
mod protocol;
mod state;
#[cfg(unix)]
mod transport;
#[cfg(unix)]
mod worker;

#[cfg(test)]
mod tests;

/// Emitted to every window whenever the connection state changes, so Settings
/// can show the live status without polling the command.
pub use crate::events::DISCORD_PRESENCE_STATUS as STATUS_EVENT;
#[allow(
    unused_imports,
    reason = "the facade keeps the public application id on the module path"
)]
pub use protocol::DISCORD_APP_ID;
pub use state::DiscordPresence;

#[allow(
    unused_imports,
    reason = "the facade keeps the Rich Presence wire types on the module path"
)]
pub use activity::{PresenceActivity, PresenceStatus, PresenceUser};
pub(crate) use commands::*;
