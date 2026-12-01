//! Discord's local IPC socket: discovery, framing and replies.

use std::io::{Read, Write};
use std::os::unix::net::UnixStream;
use std::path::PathBuf;
use std::time::Duration;

use serde_json::Value;

use super::activity::PresenceUser;
use super::protocol::{frame, handshake_payload, DISCORD_APP_ID};

pub(super) fn socket_candidates() -> Vec<PathBuf> {
    let mut roots: Vec<PathBuf> = Vec::new();
    if let Some(dir) = std::env::var_os("XDG_RUNTIME_DIR") {
        let dir = PathBuf::from(dir);
        roots.push(dir.join("app/com.discordapp.Discord"));
        roots.push(dir.join("app/com.discordapp.DiscordCanary"));
        roots.push(dir);
    }
    roots.push(std::env::temp_dir());
    roots.push(PathBuf::from("/tmp"));
    let mut paths = Vec::new();
    for root in roots {
        for index in 0..10 {
            let path = root.join(format!("discord-ipc-{index}"));
            if !paths.contains(&path) {
                paths.push(path);
            }
        }
    }
    paths
}

pub(super) fn connect_first(paths: &[PathBuf]) -> Option<(UnixStream, PathBuf)> {
    for path in paths {
        if let Ok(stream) = UnixStream::connect(path) {
            return Some((stream, path.clone()));
        }
    }
    None
}

pub(super) fn read_frame_with_opcode(stream: &mut UnixStream) -> std::io::Result<(u32, Vec<u8>)> {
    let mut header = [0u8; 8];
    stream.read_exact(&mut header)?;
    let opcode = u32::from_le_bytes([header[0], header[1], header[2], header[3]]);
    let length = u32::from_le_bytes([header[4], header[5], header[6], header[7]]) as usize;
    if length > 64 * 1024 {
        return Err(std::io::Error::new(
            std::io::ErrorKind::InvalidData,
            "Discord IPC frame is too large",
        ));
    }
    let mut payload = vec![0u8; length];
    stream.read_exact(&mut payload)?;
    Ok((opcode, payload))
}

/// READY carries the local user. Only whitelisted profile fields are kept;
/// a silent or malformed reply simply leaves the header absent.
fn user_from_ready(payload: &[u8]) -> Option<PresenceUser> {
    let reply: Value = serde_json::from_slice(payload).ok()?;
    if reply.get("evt")?.as_str()? != "READY" {
        return None;
    }
    let user = reply.get("data")?.get("user")?;
    let id = user.get("id")?.as_str()?.to_string();
    let username = user.get("username")?.as_str()?.to_string();
    let global_name = user
        .get("global_name")
        .and_then(Value::as_str)
        .map(str::to_string);
    let avatar = user
        .get("avatar")
        .and_then(Value::as_str)
        .map(str::to_string);
    Some(PresenceUser {
        id,
        username,
        global_name,
        avatar,
    })
}

/// Result of reading one IPC reply. A PING is answered internally and the
/// read continues; a CLOSE or a broken frame ends the session so the
/// worker can reconnect instead of trusting a misaligned stream.
#[derive(Debug)]
pub(super) enum Reply {
    Answered {
        rejection: Option<String>,
        user: Option<PresenceUser>,
    },
    Close,
    Failed(String),
}

/// Discord answers every SET_ACTIVITY with a command reply or an ERROR
/// frame. Read with a short timeout so a rejection reaches the settings
/// panel and a partial frame never leaves the stream out of sync.
pub(super) fn read_reply(stream: &mut UnixStream) -> Reply {
    let _ = stream.set_read_timeout(Some(Duration::from_millis(300)));
    let mut pings = 0;
    // READY can arrive after the handshake read timed out. Keep it instead
    // of treating it as the command reply: the worker needs the identity.
    let mut user: Option<PresenceUser> = None;
    let outcome = loop {
        let (opcode, payload) = match read_frame_with_opcode(stream) {
            Ok(frame) => frame,
            Err(error) => break Reply::Failed(error.to_string()),
        };
        match opcode {
            // PING (3) must be answered with PONG (4) and the same payload.
            3 => {
                pings += 1;
                if pings > 8 {
                    break Reply::Failed("too many PING frames".to_string());
                }
                if let Err(error) = stream.write_all(&frame(4, &payload)) {
                    break Reply::Failed(error.to_string());
                }
            }
            2 => break Reply::Close,
            _ => {
                if let Some(found) = user_from_ready(&payload) {
                    user = Some(found);
                    continue;
                }
                let value: Value = match serde_json::from_slice(&payload) {
                    Ok(value) => value,
                    Err(error) => break Reply::Failed(error.to_string()),
                };
                let rejection = if value.get("evt").and_then(Value::as_str) == Some("ERROR") {
                    let data = value.get("data");
                    let message = data
                        .and_then(|data| data.get("message"))
                        .and_then(Value::as_str)
                        .unwrap_or("Discord rejected the activity");
                    match data
                        .and_then(|data| data.get("code"))
                        .and_then(Value::as_i64)
                    {
                        Some(code) => Some(format!("{message} ({code})")),
                        None => Some(message.to_string()),
                    }
                } else {
                    None
                };
                break Reply::Answered { rejection, user };
            }
        }
    };
    let _ = stream.set_read_timeout(None);
    outcome
}

/// Kept for the framing tests: PING/CLOSE are still surfaced as a reason.
#[cfg(test)]
pub(super) fn read_reply_error(stream: &mut UnixStream) -> Option<String> {
    match read_reply(stream) {
        Reply::Answered { rejection, .. } => rejection,
        Reply::Close => Some("Discord closed the connection".to_string()),
        Reply::Failed(reason) => Some(reason),
    }
}

/// Handshake with the app id and drain the READY reply. A silent server is
/// still usable: Discord does not guarantee the reply before the first
/// activity, so a read timeout is not a failure.
pub(super) fn open_stream_at(
    paths: &[PathBuf],
) -> Result<(UnixStream, Option<PresenceUser>), String> {
    let (mut stream, _) = connect_first(paths).ok_or_else(|| "discord-not-running".to_string())?;
    stream
        .set_read_timeout(Some(Duration::from_millis(500)))
        .map_err(|error| error.to_string())?;
    stream
        .write_all(&frame(0, handshake_payload(DISCORD_APP_ID).as_bytes()))
        .map_err(|error| error.to_string())?;
    let user = read_frame_with_opcode(&mut stream)
        .ok()
        .and_then(|(_, payload)| user_from_ready(&payload));
    let _ = stream.set_read_timeout(None);
    Ok((stream, user))
}

#[cfg(test)]
pub(super) fn temp_socket(name: &str) -> (PathBuf, PathBuf) {
    let dir = std::env::temp_dir().join(format!(
        "kernelcode-discord-{name}-{}",
        uuid::Uuid::new_v4()
    ));
    std::fs::create_dir_all(&dir).unwrap();
    let path = dir.join("discord-ipc-0");
    (dir, path)
}
