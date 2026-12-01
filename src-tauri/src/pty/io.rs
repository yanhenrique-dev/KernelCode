//! Coalesced reads toward the webview and the bounded write queue that feeds
//! each session's dedicated writer thread.

use std::time::Duration;

use tauri::{AppHandle, Emitter, Manager};

use crate::events::PTY_DATA as DATA_EVENT;

use super::model::{PtyData, PtyHost};

pub(super) const READ_CHUNK: usize = 32 * 1024;
/// Cap how often a busy PTY hops the webview. Each `emit` is a JS eval; a
/// flood of small reads was thousands per second and froze input.
pub(super) const PTY_COALESCE: Duration = Duration::from_millis(8);
/// Each submitted piece is at most this big before it crosses the channel.
pub(super) const WRITE_CHUNK: usize = 64 * 1024;
/// Roughly 4 MiB queued before a submit blocks: bounded instead of unbounded
/// buffering, without making a normal burst wait.
pub(super) const WRITE_QUEUE: usize = 64;

pub(super) fn emit_pty_data(app: &AppHandle, id: &str, pid: u32, bytes: &[u8]) {
    if bytes.is_empty() {
        return;
    }
    // A replaced terminal reuses its id; a reader left behind by the old
    // shell must not paint its late output into the new one.
    if app
        .try_state::<PtyHost>()
        .and_then(|host| host.get(id))
        .is_none_or(|live| live.pid != pid)
    {
        return;
    }
    let data = base64::Engine::encode(&base64::engine::general_purpose::STANDARD, bytes);
    let _ = app.emit(
        DATA_EVENT,
        PtyData {
            id: id.to_string(),
            data,
        },
    );
}

#[cfg(unix)]
pub(super) fn pty_should_flush(buffered: usize, since: Duration) -> bool {
    buffered >= READ_CHUNK || since >= PTY_COALESCE
}

#[cfg(unix)]
pub(super) fn wait_readable(fd: i32, timeout: Duration) -> bool {
    if timeout.is_zero() {
        return false;
    }
    let mut pollfd = libc::pollfd {
        fd,
        events: libc::POLLIN,
        revents: 0,
    };
    let ms = timeout.as_millis().min(i32::MAX as u128) as i32;
    // SAFETY: `pollfd` is a live, correctly initialized one-element array.
    unsafe { libc::poll(&mut pollfd, 1, ms) > 0 }
}
