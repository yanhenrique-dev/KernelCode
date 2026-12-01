//! The five Tauri entry points for a terminal session.

use std::sync::atomic::Ordering;

use tauri::{AppHandle, State};

use crate::error::AppResult;

use super::fd::resize_fd;
use super::io::WRITE_CHUNK;
use super::labels::foreground_label;
use super::model::{close_live, PtyHost, PtyStatus};
use super::shell::working_dir;
use super::signals::{hangup_foreground, terminate};
use super::spawn::spawn_unix;

/// Off the main thread: a cold `pty_spawn` forks the shell and may canonize a
/// worktree path, which is disk work the main thread should not sit on.
#[tauri::command(async)]
pub fn pty_spawn(
    app: AppHandle,
    host: State<'_, PtyHost>,
    id: String,
    cwd: String,
    cols: u16,
    rows: u16,
) -> AppResult<()> {
    let workdir = working_dir(&cwd);
    let _reservation = crate::worktree_lifecycle::reserve_spawn(&workdir)?;
    if let Some(prev) = host.remove(&id) {
        terminate(prev.pid);
        #[cfg(unix)]
        close_live(&prev);
    }

    spawn_unix(app, host, id, workdir, cols.max(2), rows.max(2))
}

/// Off the IPC thread: a write can block on the PTY queue, and a blocked main
/// thread froze every open terminal at once. Submissions go through the
/// session's bounded channel and preserve order; the writer thread does the
/// actual fd writes.
#[tauri::command(async)]
pub async fn pty_write(host: State<'_, PtyHost>, id: String, data: String) -> AppResult<()> {
    let live = host
        .get(&id)
        .ok_or_else(|| "Terminal is not running".to_string())?;
    tauri::async_runtime::spawn_blocking(move || {
        let serializer = live.writer.lock().expect("pty writer lock poisoned");
        for chunk in data.as_bytes().chunks(WRITE_CHUNK) {
            serializer
                .send(chunk.to_vec())
                .map_err(|_| "Terminal is not running".to_string())?;
        }
        Ok(())
    })
    .await
    .map_err(|error| format!("Failed to write to terminal: {error}"))?
}

#[tauri::command]
pub fn pty_resize(host: State<PtyHost>, id: String, cols: u16, rows: u16) -> AppResult<()> {
    let live = host
        .get(&id)
        .ok_or_else(|| "Terminal is not running".to_string())?;
    if live.closed.load(Ordering::SeqCst) {
        return Err("Terminal is not running".into());
    }
    live.with_master(|fd| resize_fd(fd, cols.max(2), rows.max(2)))
        .unwrap_or_else(|| Err("Terminal is not running".into()))
}

/// Off the main thread: outside Linux a running command costs a `ps` fork,
/// and the title poll calls it once a second for every open terminal.
#[tauri::command(async)]
pub fn pty_status(host: State<'_, PtyHost>, id: String) -> AppResult<PtyStatus> {
    let live = host
        .get(&id)
        .ok_or_else(|| "Terminal is not running".to_string())?;
    #[cfg(unix)]
    {
        if live.closed.load(Ordering::SeqCst) {
            return Err("Terminal is not running".into());
        }
        let foreground = live
            .with_master(|fd| foreground_label(fd, live.pid))
            .flatten();
        Ok(PtyStatus { foreground })
    }
}

#[tauri::command]
pub fn pty_kill(host: State<PtyHost>, id: String) -> AppResult<()> {
    if let Some(live) = host.remove(&id) {
        #[cfg(unix)]
        live.with_master(hangup_foreground);
        terminate(live.pid);
        #[cfg(unix)]
        close_live(&live);
    }
    Ok(())
}
