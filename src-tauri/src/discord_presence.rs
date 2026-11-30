//! Discord Rich Presence over the local IPC socket.
//!
//! Discord exposes a local socket (discord-ipc-N) that speaks a tiny framed
//! JSON protocol: an opcode and a length in little endian, then the payload.
//! The frontend decides what may be shared; this module only validates the
//! strings, coalesces updates and keeps the connection alive.

use std::sync::{Arc, Condvar, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter};

use crate::error::AppResult;

/// Emitted to every window whenever the connection state changes, so Settings
/// can show the live status without polling the command.
pub use crate::events::DISCORD_PRESENCE_STATUS as STATUS_EVENT;

/// Public Rich Presence application id (no secret involved).
pub const DISCORD_APP_ID: &str = "1572938107051966554";
/// Discord accepts five updates per twenty seconds; four keeps a margin.
const MIN_UPDATE_INTERVAL: Duration = Duration::from_secs(5);
/// Resend the unchanged activity this often so a dead socket is noticed even
/// when the activity stays still. Well above the 5/20s rate limit.
const HEARTBEAT_INTERVAL: Duration = Duration::from_secs(30);
/// How long to wait before retrying while Discord is not running.
const RECONNECT_DELAY: Duration = Duration::from_secs(10);
/// Discord truncates every activity field at 128 characters; keep a margin.
const MAX_FIELD_CHARS: usize = 120;

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PresenceActivity {
    #[serde(default)]
    pub details: String,
    #[serde(default)]
    pub state: Option<String>,
    /// Start of the current turn, in Unix milliseconds.
    #[serde(default)]
    pub started_at: Option<i64>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PresenceUser {
    pub id: String,
    pub username: String,
    pub global_name: Option<String>,
    pub avatar: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PresenceStatus {
    pub enabled: bool,
    pub connected: bool,
    pub reason: Option<String>,
    pub user: Option<PresenceUser>,
}

struct Shared {
    activity: Option<PresenceActivity>,
    connected: bool,
    reason: Option<String>,
    user: Option<PresenceUser>,
    shutdown: bool,
}

/// Owns the background worker. Managed by Tauri so the thread lives with the
/// app instead of a command call.
pub struct DiscordPresence {
    shared: Arc<(Mutex<Shared>, Condvar)>,
}

impl Default for DiscordPresence {
    fn default() -> Self {
        Self {
            shared: Arc::new((
                Mutex::new(Shared {
                    activity: None,
                    connected: false,
                    reason: None,
                    user: None,
                    shutdown: false,
                }),
                Condvar::new(),
            )),
        }
    }
}

impl DiscordPresence {
    /// Start the worker after Tauri is up, so it can emit status events.
    pub(crate) fn init(&self, app: &AppHandle) {
        let worker = Arc::clone(&self.shared);
        let app = app.clone();
        let _ = std::thread::Builder::new()
            .name("discord-presence".into())
            .spawn(move || run_worker(worker, app));
    }

    fn set_activity(&self, activity: Option<PresenceActivity>) {
        let (lock, wake) = &*self.shared;
        {
            let mut shared = lock.lock().unwrap_or_else(|error| error.into_inner());
            shared.activity = activity.and_then(sanitize_activity);
            shared.connected = shared.connected && shared.activity.is_some();
            if shared.activity.is_none() {
                shared.reason = None;
            }
        }
        wake.notify_all();
    }

    fn status(&self) -> PresenceStatus {
        status_from(&self.shared)
    }
}

fn status_from(shared: &Arc<(Mutex<Shared>, Condvar)>) -> PresenceStatus {
    let (lock, _) = &**shared;
    let shared = lock.lock().unwrap_or_else(|error| error.into_inner());
    PresenceStatus {
        enabled: shared.activity.is_some(),
        connected: shared.connected,
        reason: shared.reason.clone(),
        user: shared.user.clone(),
    }
}

fn sanitize_field(value: &str) -> String {
    value
        .replace(['\n', '\r', '\t'], " ")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .chars()
        .take(MAX_FIELD_CHARS)
        .collect()
}

fn sanitize_activity(activity: PresenceActivity) -> Option<PresenceActivity> {
    let details = sanitize_field(&activity.details);
    let state = activity.state.as_deref().map(sanitize_field);
    let state = state.filter(|value| !value.is_empty());
    if details.is_empty() && state.is_none() {
        return None;
    }
    Some(PresenceActivity {
        details,
        state,
        started_at: activity.started_at.filter(|value| *value > 0),
    })
}

fn activity_json(activity: &PresenceActivity) -> Value {
    let mut object = serde_json::Map::new();
    if !activity.details.is_empty() {
        object.insert("details".into(), Value::String(activity.details.clone()));
    }
    if let Some(state) = &activity.state {
        object.insert("state".into(), Value::String(state.clone()));
    }
    if let Some(start) = activity.started_at {
        object.insert("timestamps".into(), json!({ "start": start }));
    }
    // Watching instead of Playing: an editor should not claim a game, and the
    // client does not attach the "time played" counter to it.
    object.insert("type".into(), json!(3));
    object.insert(
        "assets".into(),
        json!({ "large_image": "logo", "large_text": "KernelCode" }),
    );
    Value::Object(object)
}

fn set_activity_payload(pid: u32, activity: Option<&PresenceActivity>, nonce: &str) -> String {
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

fn handshake_payload(app_id: &str) -> String {
    json!({ "v": 1, "client_id": app_id }).to_string()
}

/// One Discord IPC frame: opcode and payload length, both little endian.
fn frame(opcode: u32, payload: &[u8]) -> Vec<u8> {
    let mut out = Vec::with_capacity(8 + payload.len());
    out.extend_from_slice(&opcode.to_le_bytes());
    out.extend_from_slice(&(payload.len() as u32).to_le_bytes());
    out.extend_from_slice(payload);
    out
}

fn nonce(counter: u64) -> String {
    let millis = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|value| value.as_millis())
        .unwrap_or(0);
    format!("{millis}-{counter}")
}

#[cfg(unix)]
mod transport {
    use super::{
        activity_json, frame, handshake_payload, nonce, set_activity_payload, status_from,
        AppHandle, Arc, Condvar, Duration, Emitter, Instant, Mutex, PresenceStatus, PresenceUser,
        Shared, DISCORD_APP_ID, HEARTBEAT_INTERVAL, MIN_UPDATE_INTERVAL, RECONNECT_DELAY,
        STATUS_EVENT,
    };
    use serde_json::Value;
    use std::io::{Read, Write};
    use std::os::unix::net::UnixStream;
    use std::path::PathBuf;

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

    pub(super) fn read_frame_with_opcode(
        stream: &mut UnixStream,
    ) -> std::io::Result<(u32, Vec<u8>)> {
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
        let (mut stream, _) =
            connect_first(paths).ok_or_else(|| "discord-not-running".to_string())?;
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

    fn set_shared(
        shared: &Arc<(Mutex<Shared>, Condvar)>,
        emit: &dyn Fn(PresenceStatus),
        connected: bool,
        reason: Option<String>,
        user: Option<PresenceUser>,
    ) {
        let changed = {
            let (lock, _) = &**shared;
            let mut guard = lock.lock().unwrap_or_else(|error| error.into_inner());
            let changed =
                guard.connected != connected || guard.reason != reason || guard.user != user;
            guard.connected = connected;
            guard.reason = reason;
            guard.user = user;
            changed
        };
        // Only real transitions reach the UI: a failed write every five
        // seconds must not flood it with identical events.
        if changed {
            emit(status_from(shared));
        }
    }

    /// Worker timings. Tests shorten them so the heartbeat and reconnect are
    /// observable without waiting for the production intervals.
    pub(super) struct WorkerTimings {
        pub(super) heartbeat: Duration,
        pub(super) reconnect: Duration,
    }

    impl Default for WorkerTimings {
        fn default() -> Self {
            Self {
                heartbeat: HEARTBEAT_INTERVAL,
                reconnect: RECONNECT_DELAY,
            }
        }
    }

    pub(super) fn run_worker(shared: Arc<(Mutex<Shared>, Condvar)>, app: AppHandle) {
        let emit = |status: PresenceStatus| {
            let _ = app.emit(STATUS_EVENT, status);
        };
        run_worker_with(shared, &emit, &socket_candidates, WorkerTimings::default());
    }

    pub(super) fn run_worker_with(
        shared: Arc<(Mutex<Shared>, Condvar)>,
        emit: &dyn Fn(PresenceStatus),
        candidates: &dyn Fn() -> Vec<PathBuf>,
        timings: WorkerTimings,
    ) {
        let pid = std::process::id();
        let mut stream: Option<UnixStream> = None;
        let mut last_key: Option<String> = None;
        let mut last_sent: Option<Instant> = None;
        let mut retry_at = Instant::now();
        let mut counter: u64 = 0;
        let mut user: Option<PresenceUser> = None;
        // A failed clear gets one immediate retry before the normal reconnect
        // cycle, so turning the feature off takes effect within a second.
        let mut clear_retry = false;

        loop {
            let (lock, wake) = &*shared;
            let mut guard = lock.lock().unwrap_or_else(|error| error.into_inner());
            if guard.shutdown {
                break;
            }
            let wait = if guard.activity.is_some() || last_key.is_some() {
                Duration::from_millis(200)
            } else {
                Duration::from_millis(1000)
            };
            let (next, _) = wake
                .wait_timeout(guard, wait)
                .unwrap_or_else(|error| error.into_inner());
            guard = next;
            if guard.shutdown {
                break;
            }
            let activity = guard.activity.clone();
            drop(guard);

            let desired = activity
                .as_ref()
                .map(|value| activity_json(value).to_string());
            // Nothing to show and nothing to clear: stay off Discord entirely.
            if activity.is_none() && last_key.is_none() {
                continue;
            }
            // Clearing is urgent: it never waits for the 5-second window.
            let is_clear = activity.is_none() && last_key.is_some();
            // A dead socket only fails when it is used. Resend the unchanged
            // activity periodically so a peer that closed stays invisible.
            let unchanged = desired == last_key && stream.is_some();
            let heartbeat =
                unchanged && last_sent.is_some_and(|sent| sent.elapsed() >= timings.heartbeat);
            if unchanged && !heartbeat {
                continue;
            }
            if Instant::now() < retry_at {
                continue;
            }
            // Real activity changes keep the existing coalescing window;
            // heartbeats and clears run on their own schedule.
            if !heartbeat
                && !is_clear
                && last_sent.is_some_and(|sent| sent.elapsed() < MIN_UPDATE_INTERVAL)
            {
                continue;
            }
            if stream.is_none() {
                match open_stream_at(&candidates()) {
                    Ok((connection, found)) => {
                        stream = Some(connection);
                        user = found;
                        set_shared(&shared, emit, true, None, user.clone());
                    }
                    Err(reason) => {
                        last_key = None;
                        last_sent = None;
                        clear_retry = false;
                        user = None;
                        set_shared(&shared, emit, false, Some(reason), None);
                        retry_at = Instant::now() + timings.reconnect;
                        continue;
                    }
                }
            }
            counter += 1;
            // A fresh nonce identifies each write; the activity keeps the same
            // text and frozen start timestamp on heartbeats.
            let payload = set_activity_payload(pid, activity.as_ref(), &nonce(counter));
            // A broken invariant here must degrade to a reconnect, not panic
            // the worker thread and leave the status claiming connected.
            let Some(active_stream) = stream.as_mut() else {
                continue;
            };
            let result = active_stream.write_all(&frame(1, payload.as_bytes()));
            let failure = match result {
                Ok(()) => match stream.as_mut().map(read_reply) {
                    Some(Reply::Answered {
                        rejection,
                        user: found,
                    }) => {
                        if found.is_some() {
                            user = found;
                        }
                        last_key = desired;
                        last_sent = Some(Instant::now());
                        clear_retry = false;
                        set_shared(&shared, emit, true, rejection, user.clone());
                        None
                    }
                    Some(Reply::Close) => Some("Discord closed the connection".to_string()),
                    Some(Reply::Failed(reason)) => Some(reason),
                    None => Some("Discord socket is unavailable".to_string()),
                },
                Err(error) => Some(error.to_string()),
            };
            if let Some(reason) = failure {
                // A partial frame or a timeout leaves the stream out of sync.
                // Drop it and never claim the write was delivered.
                let retry_clear_now = is_clear && !clear_retry;
                stream = None;
                user = None;
                if retry_clear_now {
                    clear_retry = true;
                } else {
                    last_key = None;
                    last_sent = None;
                    clear_retry = false;
                }
                set_shared(&shared, emit, false, Some(reason), None);
                retry_at = Instant::now()
                    + if retry_clear_now {
                        Duration::ZERO
                    } else {
                        timings.reconnect
                    };
            }
        }

        if let Some(mut connection) = stream {
            let payload = set_activity_payload(pid, None, &nonce(counter + 1));
            let _ = connection.write_all(&frame(1, payload.as_bytes()));
        }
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
}

#[cfg(unix)]
use transport::run_worker;

/// Replace the activity shown in Discord. `None` clears it.
#[tauri::command]
pub fn discord_presence_set(
    presence: tauri::State<'_, DiscordPresence>,
    activity: Option<PresenceActivity>,
) -> AppResult<()> {
    presence.set_activity(activity);
    Ok(())
}

#[tauri::command]
pub fn discord_presence_status(presence: tauri::State<'_, DiscordPresence>) -> PresenceStatus {
    presence.status()
}

#[cfg(test)]
mod tests {
    #[cfg(unix)]
    use super::transport;
    use super::{
        activity_json, frame, handshake_payload, sanitize_activity, set_activity_payload,
        DiscordPresence, PresenceActivity, PresenceStatus, DISCORD_APP_ID, MAX_FIELD_CHARS,
    };
    use serde_json::Value;
    #[cfg(unix)]
    use std::io::Write;
    #[cfg(unix)]
    use std::sync::mpsc;
    #[cfg(unix)]
    use std::sync::{Arc, Mutex};
    #[cfg(unix)]
    use std::thread;
    #[cfg(unix)]
    use std::time::{Duration, Instant};

    #[test]
    fn frames_carry_the_opcode_and_a_little_endian_length() {
        let framed = frame(0, b"{}");
        assert_eq!(&framed[..4], &0u32.to_le_bytes());
        assert_eq!(&framed[4..8], &2u32.to_le_bytes());
        assert_eq!(&framed[8..], b"{}");
    }

    #[test]
    fn handshake_names_the_public_app_id() {
        let payload: Value = serde_json::from_str(&handshake_payload(DISCORD_APP_ID)).unwrap();
        assert_eq!(payload["v"], 1);
        assert_eq!(payload["client_id"], DISCORD_APP_ID);
    }

    #[test]
    fn activity_json_omits_missing_fields_and_keeps_the_asset() {
        let activity = PresenceActivity {
            details: "Trabalhando".into(),
            state: Some("Em uma sessão".into()),
            started_at: Some(1_700_000_000_000),
        };
        let value = activity_json(&activity);
        assert_eq!(value["details"], "Trabalhando");
        assert_eq!(value["state"], "Em uma sessão");
        assert_eq!(value["timestamps"]["start"], 1_700_000_000_000i64);
        assert_eq!(value["assets"]["large_image"], "logo");
        assert_eq!(value["type"], 3, "watching, not playing");

        let minimal = activity_json(&PresenceActivity {
            details: "KernelCode".into(),
            state: None,
            started_at: None,
        });
        assert!(minimal.get("state").is_none());
        assert!(minimal.get("timestamps").is_none());
    }

    #[test]
    fn a_clear_sends_a_null_activity() {
        let payload: Value = serde_json::from_str(&set_activity_payload(7, None, "n1")).unwrap();
        assert_eq!(payload["cmd"], "SET_ACTIVITY");
        assert_eq!(payload["args"]["pid"], 7);
        assert!(payload["args"]["activity"].is_null());
    }

    #[test]
    fn validation_trims_and_drops_empty_activities() {
        assert!(sanitize_activity(PresenceActivity::default()).is_none());
        let cleaned = sanitize_activity(PresenceActivity {
            details: "  Trabalhando\n em  algo  ".into(),
            state: Some("   ".into()),
            started_at: Some(0),
        })
        .unwrap();
        assert_eq!(cleaned.details, "Trabalhando em algo");
        assert!(cleaned.state.is_none());
        assert!(cleaned.started_at.is_none());

        let long = sanitize_activity(PresenceActivity {
            details: "x".repeat(500),
            state: None,
            started_at: None,
        })
        .unwrap();
        assert_eq!(long.details.chars().count(), MAX_FIELD_CHARS);
    }

    #[cfg(unix)]
    #[test]
    fn a_rejected_activity_reaches_the_caller() {
        use std::os::unix::net::UnixStream;

        let (mut server, mut client) = UnixStream::pair().unwrap();
        let writer = thread::spawn(move || {
            server
                .write_all(&frame(
                    1,
                    br#"{"cmd":"SET_ACTIVITY","evt":"ERROR","data":{"code":4000,"message":"Invalid Asset"}}"#,
                ))
                .unwrap();
        });

        let error = transport::read_reply_error(&mut client).expect("error frame");
        assert_eq!(error, "Invalid Asset (4000)");
        writer.join().unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn a_normal_command_reply_is_not_an_error() {
        use std::os::unix::net::UnixStream;

        let (mut server, mut client) = UnixStream::pair().unwrap();
        let writer = thread::spawn(move || {
            server
                .write_all(&frame(1, br#"{"cmd":"SET_ACTIVITY","evt":null,"data":{}}"#))
                .unwrap();
        });

        assert!(transport::read_reply_error(&mut client).is_none());
        writer.join().unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn speaks_the_discord_ipc_protocol() {
        use std::os::unix::net::UnixListener;
        use std::thread;

        let (dir, path) = transport::temp_socket("protocol");
        let listener = UnixListener::bind(&path).unwrap();
        let server = thread::spawn(move || {
            let (mut connection, _) = listener.accept().unwrap();
            let handshake = transport::read_frame_with_opcode(&mut connection)
                .unwrap()
                .1;
            // A READY reply with the local user, read from the handshake.
            connection
                .write_all(&frame(
                    1,
                    br#"{"cmd":"DISPATCH","evt":"READY","data":{"user":{"id":"123","username":"nick","global_name":"Nick","avatar":"abc"}}}"#,
                ))
                .unwrap();
            let activity = transport::read_frame_with_opcode(&mut connection)
                .unwrap()
                .1;
            (handshake, activity)
        });

        let (mut client, found_user) = transport::open_stream_at(&[path]).expect("connect");
        let user = found_user.expect("READY carries the user");
        assert_eq!(user.username, "nick");
        assert_eq!(user.global_name.as_deref(), Some("Nick"));
        let activity = PresenceActivity {
            details: "Trabalhando".into(),
            state: Some("Ocioso".into()),
            started_at: None,
        };
        client
            .write_all(&frame(
                1,
                set_activity_payload(42, Some(&activity), "n1").as_bytes(),
            ))
            .unwrap();

        let (handshake, payload) = server.join().unwrap();
        let handshake: Value = serde_json::from_slice(&handshake).unwrap();
        assert_eq!(handshake["client_id"], DISCORD_APP_ID);
        let payload: Value = serde_json::from_slice(&payload).unwrap();
        assert_eq!(payload["cmd"], "SET_ACTIVITY");
        assert_eq!(payload["args"]["pid"], 42);
        assert_eq!(payload["args"]["activity"]["details"], "Trabalhando");
        assert_eq!(payload["args"]["activity"]["state"], "Ocioso");
        drop(client);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[cfg(unix)]
    #[test]
    fn connect_reports_a_missing_discord_without_panicking() {
        let (dir, path) = transport::temp_socket("missing");
        assert!(transport::open_stream_at(&[path]).is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[cfg(unix)]
    #[test]
    fn ping_is_answered_with_pong_and_the_reply_still_read() {
        use std::os::unix::net::UnixStream;

        let (mut server, mut client) = UnixStream::pair().unwrap();
        let writer = thread::spawn(move || {
            server.write_all(&frame(3, br#"{"nonce":"p1"}"#)).unwrap();
            let pong = transport::read_frame_with_opcode(&mut server).unwrap();
            server
                .write_all(&frame(1, br#"{"cmd":"SET_ACTIVITY","evt":null,"data":{}}"#))
                .unwrap();
            pong
        });

        let reply = transport::read_reply(&mut client);
        let (opcode, payload) = writer.join().unwrap();
        assert_eq!(opcode, 4, "PING is answered with PONG");
        assert_eq!(payload.as_slice(), br#"{"nonce":"p1"}"#);
        assert!(matches!(
            reply,
            transport::Reply::Answered {
                rejection: None,
                ..
            }
        ));
    }

    #[cfg(unix)]
    #[test]
    fn close_frame_ends_the_session() {
        use std::os::unix::net::UnixStream;

        let (mut server, mut client) = UnixStream::pair().unwrap();
        let writer = thread::spawn(move || {
            server
                .write_all(&frame(2, br#"{"message":"closing"}"#))
                .unwrap();
        });

        let reply = transport::read_reply(&mut client);
        writer.join().unwrap();
        assert!(matches!(reply, transport::Reply::Close));
    }

    #[cfg(unix)]
    #[test]
    fn a_partial_frame_is_a_failed_read_not_a_silent_success() {
        use std::os::unix::net::UnixStream;

        let (mut server, mut client) = UnixStream::pair().unwrap();
        let framed = frame(1, br#"{"cmd":"SET_ACTIVITY","evt":null,"data":{}}"#);
        let writer = thread::spawn(move || {
            server.write_all(&framed[..14]).unwrap();
        });

        let reply = transport::read_reply(&mut client);
        writer.join().unwrap();
        assert!(matches!(reply, transport::Reply::Failed(_)));
    }

    #[cfg(unix)]
    #[test]
    fn heartbeat_uses_a_fresh_nonce_and_reconnects_a_dead_socket() {
        use std::os::unix::net::UnixListener;

        const READY: &[u8] =
            br#"{"cmd":"DISPATCH","evt":"READY","data":{"user":{"id":"1","username":"nick"}}}"#;
        const REPLY: &[u8] = br#"{"cmd":"SET_ACTIVITY","evt":null,"data":{}}"#;

        let (dir, path) = transport::temp_socket("heartbeat");
        let listener = UnixListener::bind(&path).unwrap();
        let (tx, rx) = mpsc::channel();
        let (resumed_tx, resumed_rx) = mpsc::channel();

        let server = thread::spawn(move || {
            let (mut first, _) = listener.accept().unwrap();
            let handshake = transport::read_frame_with_opcode(&mut first).unwrap().1;
            first.write_all(&frame(1, READY)).unwrap();
            let activity = transport::read_frame_with_opcode(&mut first).unwrap().1;
            first.write_all(&frame(1, REPLY)).unwrap();
            let heartbeat = transport::read_frame_with_opcode(&mut first).unwrap().1;
            first.write_all(&frame(1, REPLY)).unwrap();
            tx.send((handshake, activity, heartbeat)).unwrap();
            // Close the peer without changing the activity. The next heartbeat
            // write must fail and take the reconnect path.
            drop(first);

            let (mut second, _) = listener.accept().unwrap();
            let _ = transport::read_frame_with_opcode(&mut second).unwrap();
            second.write_all(&frame(1, READY)).unwrap();
            let resumed = transport::read_frame_with_opcode(&mut second).unwrap().1;
            second.write_all(&frame(1, REPLY)).unwrap();
            resumed_tx.send(resumed).unwrap();
        });

        let presence = DiscordPresence::default();
        presence.set_activity(Some(PresenceActivity {
            details: "Trabalhando".into(),
            state: Some("Ocioso".into()),
            started_at: Some(1_700_000_000_000),
        }));

        let statuses: Arc<Mutex<Vec<PresenceStatus>>> = Arc::new(Mutex::new(Vec::new()));
        let seen = Arc::clone(&statuses);
        let shared = Arc::clone(&presence.shared);
        let worker = thread::spawn(move || {
            let emit = move |status: PresenceStatus| {
                seen.lock().unwrap().push(status);
            };
            transport::run_worker_with(
                shared,
                &emit,
                &|| vec![path.clone()],
                transport::WorkerTimings {
                    heartbeat: Duration::from_millis(200),
                    reconnect: Duration::from_millis(200),
                },
            );
        });

        let (handshake, activity, heartbeat) = rx
            .recv_timeout(Duration::from_secs(5))
            .expect("activity and heartbeat frames");
        let handshake: Value = serde_json::from_slice(&handshake).unwrap();
        assert_eq!(handshake["client_id"], DISCORD_APP_ID);
        let sent: Value = serde_json::from_slice(&activity).unwrap();
        let repeated: Value = serde_json::from_slice(&heartbeat).unwrap();
        assert_eq!(sent["cmd"], "SET_ACTIVITY");
        assert_eq!(sent["args"]["activity"]["details"], "Trabalhando");
        assert_eq!(
            sent["args"]["activity"]["timestamps"]["start"],
            1_700_000_000_000i64
        );
        assert_ne!(
            sent["nonce"], repeated["nonce"],
            "heartbeat gets a fresh nonce"
        );
        assert_eq!(
            sent["args"]["activity"], repeated["args"]["activity"],
            "text and timestamp stay frozen"
        );

        let resumed = resumed_rx
            .recv_timeout(Duration::from_secs(5))
            .expect("frame after reconnect");
        let resumed: Value = serde_json::from_slice(&resumed).unwrap();
        assert_eq!(
            resumed["args"]["activity"], sent["args"]["activity"],
            "reconnect keeps the same visible activity"
        );

        {
            let (lock, wake) = &*presence.shared;
            let mut guard = lock.lock().unwrap();
            guard.shutdown = true;
            wake.notify_all();
        }
        worker.join().unwrap();
        server.join().unwrap();

        let connected: Vec<bool> = statuses
            .lock()
            .unwrap()
            .iter()
            .map(|status| status.connected)
            .collect();
        assert!(
            connected.starts_with(&[true, false, true]),
            "connected -> disconnected -> reconnected, got {connected:?}"
        );
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[cfg(unix)]
    #[test]
    fn clear_skips_the_coalescing_window() {
        use std::os::unix::net::UnixListener;

        const READY: &[u8] =
            br#"{"cmd":"DISPATCH","evt":"READY","data":{"user":{"id":"1","username":"nick"}}}"#;
        const REPLY: &[u8] = br#"{"cmd":"SET_ACTIVITY","evt":null,"data":{}}"#;

        let (dir, path) = transport::temp_socket("clear-now");
        let listener = UnixListener::bind(&path).unwrap();
        let (activity_tx, activity_rx) = mpsc::channel();
        let (clear_tx, clear_rx) = mpsc::channel();

        let server = thread::spawn(move || {
            let (mut connection, _) = listener.accept().unwrap();
            let _ = transport::read_frame_with_opcode(&mut connection).unwrap();
            connection.write_all(&frame(1, READY)).unwrap();
            let _ = transport::read_frame_with_opcode(&mut connection).unwrap();
            connection.write_all(&frame(1, REPLY)).unwrap();
            activity_tx.send(()).unwrap();
            let clear = transport::read_frame_with_opcode(&mut connection)
                .unwrap()
                .1;
            connection.write_all(&frame(1, REPLY)).unwrap();
            clear_tx.send(clear).unwrap();
        });

        let presence = DiscordPresence::default();
        presence.set_activity(Some(PresenceActivity {
            details: "Trabalhando".into(),
            state: None,
            started_at: None,
        }));
        let statuses: Arc<Mutex<Vec<PresenceStatus>>> = Arc::new(Mutex::new(Vec::new()));
        let seen = Arc::clone(&statuses);
        let shared = Arc::clone(&presence.shared);
        let worker = thread::spawn(move || {
            let emit = move |status: PresenceStatus| {
                seen.lock().unwrap().push(status);
            };
            transport::run_worker_with(
                shared,
                &emit,
                &|| vec![path.clone()],
                transport::WorkerTimings {
                    heartbeat: Duration::from_secs(30),
                    reconnect: Duration::from_millis(200),
                },
            );
        });

        activity_rx
            .recv_timeout(Duration::from_secs(5))
            .expect("first activity");
        let toggled = Instant::now();
        presence.set_activity(None);
        let clear = clear_rx
            .recv_timeout(Duration::from_secs(5))
            .expect("clear frame");
        assert!(
            toggled.elapsed() < Duration::from_secs(1),
            "clear took {:?}",
            toggled.elapsed()
        );
        let value: Value = serde_json::from_slice(&clear).unwrap();
        assert_eq!(value["cmd"], "SET_ACTIVITY");
        assert!(value["args"]["activity"].is_null());

        {
            let (lock, wake) = &*presence.shared;
            let mut guard = lock.lock().unwrap();
            guard.shutdown = true;
            wake.notify_all();
        }
        worker.join().unwrap();
        server.join().unwrap();
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[cfg(unix)]
    #[test]
    fn a_failed_clear_is_retried_once_before_the_reconnect_cycle() {
        use std::os::unix::net::UnixListener;

        const READY: &[u8] =
            br#"{"cmd":"DISPATCH","evt":"READY","data":{"user":{"id":"1","username":"nick"}}}"#;
        const REPLY: &[u8] = br#"{"cmd":"SET_ACTIVITY","evt":null,"data":{}}"#;

        let (dir, path) = transport::temp_socket("clear-retry");
        let listener = UnixListener::bind(&path).unwrap();
        let (clear_tx, clear_rx) = mpsc::channel();
        let (retry_tx, retry_rx) = mpsc::channel();
        let (connected_tx, connected_rx) = mpsc::channel();

        let server = thread::spawn(move || {
            let (mut first, _) = listener.accept().unwrap();
            let _ = transport::read_frame_with_opcode(&mut first).unwrap();
            first.write_all(&frame(1, READY)).unwrap();
            // Queue replies before the worker writes: the read must not depend
            // on how the threads happen to be scheduled under load.
            first.write_all(&frame(1, REPLY)).unwrap();
            let _ = transport::read_frame_with_opcode(&mut first).unwrap();
            let clear = transport::read_frame_with_opcode(&mut first).unwrap().1;
            // A short reply: the header promises more bytes than arrive, so
            // the worker must drop this socket and retry the clear.
            first
                .write_all(&frame(1, br#"{"cmd":"SET_ACTIVITY""#))
                .unwrap();
            clear_tx.send((clear, Instant::now())).unwrap();
            drop(first);

            let (mut second, _) = listener.accept().unwrap();
            let _ = transport::read_frame_with_opcode(&mut second).unwrap();
            second.write_all(&frame(1, READY)).unwrap();
            second.write_all(&frame(1, REPLY)).unwrap();
            let retried = transport::read_frame_with_opcode(&mut second).unwrap().1;
            retry_tx.send((retried, Instant::now())).unwrap();
        });

        let presence = DiscordPresence::default();
        presence.set_activity(Some(PresenceActivity {
            details: "Trabalhando".into(),
            state: None,
            started_at: None,
        }));
        let statuses: Arc<Mutex<Vec<PresenceStatus>>> = Arc::new(Mutex::new(Vec::new()));
        let seen = Arc::clone(&statuses);
        let shared = Arc::clone(&presence.shared);
        let worker = thread::spawn(move || {
            let emit = move |status: PresenceStatus| {
                let connected = status.connected;
                seen.lock().unwrap().push(status);
                if connected {
                    let _ = connected_tx.send(());
                }
            };
            transport::run_worker_with(
                shared,
                &emit,
                &|| vec![path.clone()],
                transport::WorkerTimings {
                    heartbeat: Duration::from_secs(30),
                    reconnect: Duration::from_millis(200),
                },
            );
        });

        // Wait until the first write has published its status before toggling
        // off; otherwise that in-flight write can legitimately emit `true`
        // again after set_activity(None) flipped the shared flag.
        connected_rx
            .recv_timeout(Duration::from_secs(5))
            .expect("first connected status");
        let toggled = Instant::now();
        presence.set_activity(None);
        let (clear, first_at) = clear_rx
            .recv_timeout(Duration::from_secs(5))
            .expect("clear");
        let (retried, retry_at) = retry_rx
            .recv_timeout(Duration::from_secs(5))
            .expect("retried clear");
        assert!(
            retry_at.duration_since(toggled) < Duration::from_secs(1),
            "retry took {:?}",
            retry_at.duration_since(toggled)
        );
        assert!(retry_at > first_at);
        for frame in [clear, retried] {
            let value: Value = serde_json::from_slice(&frame).unwrap();
            assert_eq!(value["cmd"], "SET_ACTIVITY");
            assert!(value["args"]["activity"].is_null());
        }

        {
            let (lock, wake) = &*presence.shared;
            let mut guard = lock.lock().unwrap();
            guard.shutdown = true;
            wake.notify_all();
        }
        worker.join().unwrap();
        server.join().unwrap();

        // Monotonic facts instead of an exact event sequence: a duplicate
        // `true` is a real transition, not a failure of this test.
        let connected: Vec<bool> = statuses
            .lock()
            .unwrap()
            .iter()
            .map(|status| status.connected)
            .collect();
        assert_eq!(
            connected.iter().filter(|&&value| !value).count(),
            1,
            "exactly one disconnect, got {connected:?}"
        );
        assert!(
            connected.last() == Some(&true),
            "ends reconnected, got {connected:?}"
        );
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[cfg(unix)]
    #[test]
    fn too_many_pings_end_the_read() {
        use std::os::unix::net::UnixStream;

        const PING: &[u8] = br#"{"nonce":"p"}"#;

        let (mut server, mut client) = UnixStream::pair().unwrap();
        server
            .set_read_timeout(Some(Duration::from_secs(2)))
            .unwrap();
        let writer = thread::spawn(move || {
            for _ in 0..9 {
                server.write_all(&frame(3, PING)).unwrap();
            }
            for _ in 0..8 {
                let (opcode, payload) = transport::read_frame_with_opcode(&mut server).unwrap();
                assert_eq!(opcode, 4, "the first eight PINGs get PONGs");
                assert_eq!(payload.as_slice(), PING);
            }
        });

        let reply = transport::read_reply(&mut client);
        writer.join().unwrap();
        match reply {
            transport::Reply::Failed(reason) => {
                assert!(reason.contains("PING"), "unexpected failure: {reason}");
            }
            other => panic!("the ninth PING must end the read, got {other:?}"),
        }
    }

    #[cfg(unix)]
    #[test]
    fn a_late_ready_fills_the_identity_without_discarding_the_frame() {
        use std::os::unix::net::UnixListener;

        const READY: &[u8] = br#"{"cmd":"DISPATCH","evt":"READY","data":{"user":{"id":"9","username":"late","global_name":"Late","avatar":"x"}}}"#;
        const REPLY: &[u8] = br#"{"cmd":"SET_ACTIVITY","evt":null,"data":{}}"#;

        let (dir, path) = transport::temp_socket("late-ready");
        let listener = UnixListener::bind(&path).unwrap();
        let (activity_tx, activity_rx) = mpsc::channel();
        let server = thread::spawn(move || {
            let (mut connection, _) = listener.accept().unwrap();
            let _ = transport::read_frame_with_opcode(&mut connection).unwrap();
            // No READY during the handshake: it arrives only after the first
            // activity is written, once the handshake read has timed out.
            let activity = transport::read_frame_with_opcode(&mut connection)
                .unwrap()
                .1;
            connection.write_all(&frame(1, READY)).unwrap();
            connection.write_all(&frame(1, REPLY)).unwrap();
            activity_tx.send(activity).unwrap();
        });

        let presence = DiscordPresence::default();
        presence.set_activity(Some(PresenceActivity {
            details: "Trabalhando".into(),
            state: None,
            started_at: None,
        }));
        let (user_tx, user_rx) = mpsc::channel();
        let statuses: Arc<Mutex<Vec<PresenceStatus>>> = Arc::new(Mutex::new(Vec::new()));
        let seen = Arc::clone(&statuses);
        let shared = Arc::clone(&presence.shared);
        let worker = thread::spawn(move || {
            let emit = move |status: PresenceStatus| {
                seen.lock().unwrap().push(status.clone());
                if let Some(user) = status.user {
                    let _ = user_tx.send(user);
                }
            };
            transport::run_worker_with(
                shared,
                &emit,
                &|| vec![path.clone()],
                transport::WorkerTimings {
                    heartbeat: Duration::from_secs(30),
                    reconnect: Duration::from_millis(200),
                },
            );
        });

        activity_rx
            .recv_timeout(Duration::from_secs(5))
            .expect("activity reached Discord");
        let user = user_rx
            .recv_timeout(Duration::from_secs(5))
            .expect("late READY reached the identity card");
        assert_eq!(user.username, "late");
        assert_eq!(user.global_name.as_deref(), Some("Late"));

        {
            let (lock, wake) = &*presence.shared;
            let mut guard = lock.lock().unwrap();
            guard.shutdown = true;
            wake.notify_all();
        }
        worker.join().unwrap();
        server.join().unwrap();
        let _ = std::fs::remove_dir_all(&dir);
    }
}
