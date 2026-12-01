//! The background worker: coalescing, throttle, heartbeat and reconnect.

use std::io::Write;
use std::os::unix::net::UnixStream;
use std::path::PathBuf;
use std::sync::{Arc, Condvar, Mutex};
use std::time::{Duration, Instant};

use tauri::{AppHandle, Emitter};

use super::activity::{activity_json, PresenceStatus, PresenceUser};
use super::protocol::{frame, nonce, set_activity_payload};
use super::state::{status_from, Shared};
use super::transport::{open_stream_at, read_reply, socket_candidates, Reply};
use super::STATUS_EVENT;

/// Discord accepts five updates per twenty seconds; four keeps a margin.
const MIN_UPDATE_INTERVAL: Duration = Duration::from_secs(5);
/// Resend the unchanged activity this often so a dead socket is noticed even
/// when the activity stays still. Well above the 5/20s rate limit.
const HEARTBEAT_INTERVAL: Duration = Duration::from_secs(30);
/// How long to wait before retrying while Discord is not running.
const RECONNECT_DELAY: Duration = Duration::from_secs(10);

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
        let changed = guard.connected != connected || guard.reason != reason || guard.user != user;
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
