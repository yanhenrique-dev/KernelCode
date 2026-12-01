//! Forking the user's shell onto a fresh pty and wiring its reader, writer and
//! waiter threads.

use std::io::{Read, Write};
#[cfg(unix)]
use std::os::unix::io::AsRawFd;
use std::sync::atomic::AtomicBool;
use std::sync::mpsc;
use std::sync::{Arc, Mutex};
use std::thread;
#[cfg(unix)]
use std::time::Instant;

use tauri::{AppHandle, Emitter, Manager, State};

use crate::dirs_home;
use crate::error::AppResult;
use crate::events::PTY_EXIT as EXIT_EVENT;

use super::fd::{dup_master, dup_stdio, open_pty, set_cloexec, FdGuard};
use super::io::{
    emit_pty_data, pty_should_flush, wait_readable, PTY_COALESCE, READ_CHUNK, WRITE_QUEUE,
};
use super::model::{close_live, LivePty, PtyExit, PtyHost};
use super::shell::default_shell;

#[cfg(unix)]
pub(super) fn spawn_unix(
    app: AppHandle,
    host: State<PtyHost>,
    id: String,
    workdir: std::path::PathBuf,
    cols: u16,
    rows: u16,
) -> AppResult<()> {
    use std::os::unix::process::CommandExt;
    use std::process::Command;

    let (shell, args) = default_shell();
    let (master, slave) = open_pty(cols, rows)?;
    // Guard both descriptors until they are either owned by the child setup
    // or recorded in `LivePty`. A failed second `dup_stdio` used to leak the
    // first duplicate, and a failed `spawn` leaked both originals.
    let master = FdGuard::new(master);
    let slave = FdGuard::new(slave);

    let mut cmd = Command::new(&shell);
    cmd.args(&args)
        .current_dir(&workdir)
        .stdin(dup_stdio(slave.fd())?)
        .stdout(dup_stdio(slave.fd())?)
        .stderr(dup_stdio(slave.fd())?)
        .env("TERM", "xterm-256color")
        .env("COLORTERM", "truecolor")
        .env("COLORFGBG", "15;0")
        .env("TERM_PROGRAM", "KernelCode")
        .env("PATH", crate::harness::gui_search_path());
    if let Some(home) = dirs_home() {
        cmd.env("HOME", &home);
    }
    cmd.env("PWD", &workdir);

    // setsid() already creates a new session and process group. Calling
    // process_group(0) first makes the child a group leader, so setsid()
    // fails with EPERM ("Operation not permitted").
    let slave_fd = slave.fd();
    // SAFETY: Arguments are valid for this platform call and no caller memory is retained after return.
    unsafe {
        cmd.pre_exec(move || {
            if libc::setsid() < 0 {
                return Err(std::io::Error::last_os_error());
            }
            // Controlling tty is best-effort; the shell still runs without it.
            let _ = libc::ioctl(0, libc::TIOCSCTTY as _, 0);
            if slave_fd > 2 {
                libc::close(slave_fd);
            }
            Ok(())
        });
    }

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("Failed to start {shell}: {e}"))?;
    // The child holds its own Stdio duplicates now; the parent's slave copy
    // would otherwise stay open for the life of the process.
    drop(slave);
    let pid = child.id();

    set_cloexec(master.fd());
    let reader = dup_master(master.fd(), pid, &mut child)?;
    let writer_file = dup_master(master.fd(), pid, &mut child)?;
    let master = master.into_raw();

    let (write_tx, write_rx) = mpsc::sync_channel::<Vec<u8>>(WRITE_QUEUE);

    let live = Arc::new(LivePty {
        cwd: workdir.clone(),
        writer: Mutex::new(write_tx),
        master_fd: Mutex::new(master),
        pid,
        closed: AtomicBool::new(false),
    });
    host.insert(id.clone(), live);

    // One writer per PTY: the master fd is the session's choke point, so a
    // dedicated thread keeps queue order and blocks (then errors) exactly
    // where the old synchronous write blocked. Writes out live the submitter,
    // and hangup surfaces as write errors instead of silent drops.
    thread::spawn(move || {
        let mut file = writer_file;
        for chunk in write_rx {
            if file.write_all(&chunk).and_then(|_| file.flush()).is_err() {
                break;
            }
        }
    });

    let data_app = app.clone();
    let data_id = id.clone();
    thread::spawn(move || {
        let mut file = reader;
        let fd = file.as_raw_fd();
        let mut buf = vec![0_u8; READ_CHUNK];
        let mut acc = Vec::with_capacity(READ_CHUNK);
        let mut last_emit = Instant::now();
        loop {
            if acc.is_empty() {
                match file.read(&mut buf) {
                    Ok(0) => break,
                    Ok(n) => {
                        acc.extend_from_slice(&buf[..n]);
                        last_emit = Instant::now();
                    }
                    Err(_) => break,
                }
            } else if pty_should_flush(acc.len(), last_emit.elapsed())
                || !wait_readable(fd, PTY_COALESCE.saturating_sub(last_emit.elapsed()))
            {
                emit_pty_data(&data_app, &data_id, pid, &acc);
                acc.clear();
                last_emit = Instant::now();
            } else {
                match file.read(&mut buf) {
                    Ok(0) => break,
                    Ok(n) => acc.extend_from_slice(&buf[..n]),
                    Err(_) => break,
                }
            }
        }
        emit_pty_data(&data_app, &data_id, pid, &acc);
    });

    let wait_app = app;
    let wait_id = id;
    thread::spawn(move || {
        let code = child.wait().ok().and_then(|status| status.code());
        // Only announce this child. A remount/respawn reuses the id, and the
        // previous wait thread must not paint "[process exited]" on the new PTY
        // or yank the replacement out of the host map.
        let Some(host) = wait_app.try_state::<PtyHost>() else {
            return;
        };
        let Some(live) = host.remove_if_pid(&wait_id, pid) else {
            return;
        };
        close_live(&live);
        let _ = wait_app.emit(EXIT_EVENT, PtyExit { id: wait_id, code });
    });

    Ok(())
}
