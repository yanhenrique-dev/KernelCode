//! Payloads and framing for Discord's local IPC protocol.

use std::time::{SystemTime, UNIX_EPOCH};

use serde_json::json;

use super::activity::{activity_json, PresenceActivity};

/// Public Rich Presence application id (no secret involved).
pub const DISCORD_APP_ID: &str = "1572938107051966554";

pub(super) fn set_activity_payload(
    pid: u32,
    activity: Option<&PresenceActivity>,
    nonce: &str,
) -> String {
    json!({
        "cmd": "SET_ACTIVITY",
        "args": {
            "pid": pid,
            "activity": activity.map(activity_json),
        },
        "nonce": nonce,
    })
    .to_string()
}

pub(super) fn handshake_payload(app_id: &str) -> String {
    json!({ "v": 1, "client_id": app_id }).to_string()
}

/// One Discord IPC frame: opcode and payload length, both little endian.
pub(super) fn frame(opcode: u32, payload: &[u8]) -> Vec<u8> {
    let mut out = Vec::with_capacity(8 + payload.len());
    out.extend_from_slice(&opcode.to_le_bytes());
    out.extend_from_slice(&(payload.len() as u32).to_le_bytes());
    out.extend_from_slice(payload);
    out
}

pub(super) fn nonce(counter: u64) -> String {
    let millis = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|value| value.as_millis())
        .unwrap_or(0);
    format!("{millis}-{counter}")
}
