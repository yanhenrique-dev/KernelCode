use std::collections::HashMap;
use std::io::{Read, Write};
#[cfg(unix)]
use std::os::unix::io::AsRawFd;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc;
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;
#[cfg(unix)]
use std::time::Instant;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};

use crate::dirs_home;
use crate::error::AppResult;
use crate::fs::expand_home;

use crate::events::{PTY_DATA as DATA_EVENT, PTY_EXIT as EXIT_EVENT};
const READ_CHUNK: usize = 32 * 1024;
/// Cap how often a busy PTY hops the webview. Each `emit` is a JS eval; a
/// flood of small reads was thousands per second and froze input.
const PTY_COALESCE: Duration = Duration::from_millis(8);
/// Each submitted piece is at most this big before it crosses the channel.
const WRITE_CHUNK: usize = 64 * 1024;
/// Roughly 4 MiB queued before a submit blocks: bounded instead of unbounded
/// buffering, without making a normal burst wait.
const WRITE_QUEUE: usize = 64;
#[cfg(unix)]
const KILL_ESCALATE: Duration = Duration::from_secs(1);

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct PtyData {
    id: String,
    data: String,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct PtyExit {
    id: String,
    code: Option<i32>,
}

struct LivePty {
    cwd: std::path::PathBuf,
    /// Submit queue to the session's writer thread. Bounded, so a stalled
    /// shell applies backpressure instead of queueing without a limit.
    writer: Mutex<mpsc::SyncSender<Vec<u8>>>,
    /// The original master descriptor. Every ioctl holds this lock for its
    /// duration, so `close_live` cannot close it under a poll/resize that
    /// already resolved the Arc.
    master_fd: Mutex<i32>,
    pid: u32,
    closed: AtomicBool,
}

impl LivePty {
    /// Run `op` with the master fd while holding its lock. `None` means the
    /// terminal was closed and callers must report it as no longer running.
    fn with_master<T>(&self, op: impl FnOnce(i32) -> T) -> Option<T> {
        let fd = *self.master_fd.lock().expect("pty master fd lock poisoned");
        if fd < 0 {
            return None;
        }
        Some(op(fd))
    }
}

/// Close a PTY master once. The reader thread keeps a dup, so the original
/// descriptor may be closed while another command still has the ID cached.
fn close_live(live: &LivePty) {
    if !live.closed.swap(true, Ordering::SeqCst) {
        let mut fd = live.master_fd.lock().expect("pty master fd lock poisoned");
        close_fd(*fd);
        *fd = -1;
    }
}

pub struct PtyHost {
    sessions: Mutex<HashMap<String, Arc<LivePty>>>,
}

impl PtyHost {
    pub(crate) fn has_working_dir(&self, path: &std::path::Path) -> bool {
        self.sessions
            .lock()
            .expect("pty session map lock poisoned")
            .values()
            .any(|live| crate::worktrees::contains_working_dir(path, &live.cwd))
    }

    pub fn new() -> Self {
        Self {
            sessions: Mutex::new(HashMap::new()),
        }
    }

    fn insert(&self, id: String, live: Arc<LivePty>) -> Option<Arc<LivePty>> {
        self.sessions
            .lock()
            .expect("pty session map lock poisoned")
            .insert(id, live)
    }

    fn get(&self, id: &str) -> Option<Arc<LivePty>> {
        self.sessions
            .lock()
            .expect("pty session map lock poisoned")
            .get(id)
            .cloned()
    }

    fn remove(&self, id: &str) -> Option<Arc<LivePty>> {
        self.sessions
            .lock()
            .expect("pty session map lock poisoned")
            .remove(id)
    }

    fn remove_if_pid(&self, id: &str, pid: u32) -> Option<Arc<LivePty>> {
        let mut sessions = self.sessions.lock().expect("pty session map lock poisoned");
        if sessions.get(id).map(|live| live.pid) != Some(pid) {
            return None;
        }
        sessions.remove(id)
    }

    pub(crate) fn kill_all(&self) {
        let kids: Vec<Arc<LivePty>> = {
            let mut map = self.sessions.lock().expect("pty session map lock poisoned");
            map.drain().map(|(_, live)| live).collect()
        };
        let pids: Vec<u32> = kids.iter().map(|live| live.pid).collect();
        for live in kids {
            #[cfg(unix)]
            {
                hangup(live.pid);
                live.with_master(hangup_foreground);
                close_live(&live);
            }
        }
        // Quit and `Drop` both exit the process, so the SIGKILL has to land
        // before this returns. `terminate`'s detached escalate thread never gets
        // to run, and every shell is its own `setsid` session that outlives us.
        crate::harness::terminate_all(&pids);
    }
}

impl Drop for PtyHost {
    fn drop(&mut self) {
        self.kill_all();
    }
}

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

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PtyStatus {
    foreground: Option<String>,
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

#[cfg(unix)]
fn spawn_unix(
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

fn working_dir(cwd: &str) -> std::path::PathBuf {
    let path = expand_home(cwd);
    if path.is_dir() {
        return path;
    }
    dirs_home().map(std::path::PathBuf::from).unwrap_or(path)
}

/// A shell is usable when it is an absolute path to an executable file, and
/// not one of the passwd stubs (`nologin`, `false`) that exit before a prompt
/// shows up.
fn usable_shell(shell: &str) -> bool {
    use std::os::unix::fs::PermissionsExt;

    let path = std::path::Path::new(shell);
    if !path.is_absolute() {
        return false;
    }
    if matches!(
        path.file_name().and_then(|name| name.to_str()),
        Some("nologin" | "false")
    ) {
        return false;
    }
    std::fs::metadata(path)
        .map(|meta| meta.is_file() && meta.permissions().mode() & 0o111 != 0)
        .unwrap_or(false)
}

fn default_shell() -> (String, Vec<String>) {
    // A GUI launch often has no SHELL; the user's passwd entry is the
    // truth before guessing bash. Both can point at `nologin` or a missing
    // file, so each candidate is validated and the last resort is `/bin/sh`.
    let shell = std::env::var("SHELL")
        .ok()
        .filter(|shell| usable_shell(shell))
        .or_else(|| {
            crate::passwd_identity()
                .map(|identity| identity.shell)
                .filter(|shell| usable_shell(shell))
        })
        .or_else(|| {
            ["/bin/bash", "/bin/sh"]
                .into_iter()
                .find(|shell| usable_shell(shell))
                .map(str::to_string)
        })
        .unwrap_or_else(|| "/bin/sh".into());
    let args = login_args(&shell)
        .iter()
        .map(|arg| (*arg).to_string())
        .collect();
    (shell, args)
}

fn login_args(shell: &str) -> &'static [&'static str] {
    match std::path::Path::new(shell)
        .file_stem()
        .and_then(|name| name.to_str())
        .unwrap_or(shell)
    {
        "zsh" | "bash" | "sh" | "fish" => &["-l"],
        _ => &[],
    }
}

/// The hangup a closing shell expects, without `terminate`'s escalation.
#[cfg(unix)]
fn foreground_pgrp(master_fd: i32) -> Option<i32> {
    let mut pgrp: libc::pid_t = 0;
    // SAFETY: `fd` is an open terminal descriptor and `pgrp` is a live, correctly typed local.
    if unsafe { libc::ioctl(master_fd, libc::TIOCGPGRP, &mut pgrp) } != 0 || pgrp <= 1 {
        return None;
    }
    Some(pgrp)
}

/// Interactive job control puts the foreground job in its own process group.
/// Signalling only the shell's group leaves `nohup`/trap-HUP jobs alive with
/// the PTY slave open, so the reader never reaches EOF.
#[cfg(unix)]
fn hangup_foreground(master_fd: i32) {
    let Some(pgrp) = foreground_pgrp(master_fd) else {
        return;
    };
    // SAFETY: Arguments are valid for this platform call and no caller memory is retained after return.
    unsafe {
        libc::kill(-pgrp, libc::SIGHUP);
        libc::kill(-pgrp, libc::SIGTERM);
    }
    thread::spawn(move || {
        thread::sleep(KILL_ESCALATE);
        // SAFETY: Arguments are valid for this platform call and no caller memory is retained after return.
        unsafe {
            libc::kill(-pgrp, libc::SIGKILL);
        }
    });
}

#[cfg(unix)]
fn hangup(pid: u32) {
    if pid == 0 || pid == 1 {
        return;
    }
    // A negative pid would make kill(-n, ..) target a process group.
    let Ok(ipid) = i32::try_from(pid) else {
        return;
    };
    // SAFETY: Arguments are valid for this platform call and no caller memory is retained after return.
    unsafe {
        libc::kill(ipid, libc::SIGHUP);
        libc::kill(-ipid, libc::SIGHUP);
    }
}

fn terminate(pid: u32) {
    if pid == 0 || pid == 1 {
        return;
    }
    #[cfg(unix)]
    {
        // A negative pid would make kill(-n, ..) target a process group.
        let Ok(ipid) = i32::try_from(pid) else {
            return;
        };
        // SAFETY: Arguments are valid for this platform call and no caller memory is retained after return.
        unsafe {
            libc::kill(ipid, libc::SIGHUP);
            libc::kill(-ipid, libc::SIGHUP);
            libc::kill(ipid, libc::SIGTERM);
            libc::kill(-ipid, libc::SIGTERM);
        }
        thread::spawn(move || {
            thread::sleep(KILL_ESCALATE);
            // SAFETY: Arguments are valid for this platform call and no caller memory is retained after return.
            unsafe {
                libc::kill(ipid, libc::SIGKILL);
                libc::kill(-ipid, libc::SIGKILL);
            }
        });
    }
}

/// Owns a raw descriptor until the spawn path either hands it to the child
/// or stores it in `LivePty`; every early return closes it exactly once.
#[cfg(unix)]
struct FdGuard(Option<i32>);

#[cfg(unix)]
impl FdGuard {
    fn new(fd: i32) -> Self {
        Self(Some(fd))
    }

    fn fd(&self) -> i32 {
        self.0.unwrap_or(-1)
    }

    fn into_raw(mut self) -> i32 {
        self.0.take().unwrap_or(-1)
    }
}

#[cfg(unix)]
impl Drop for FdGuard {
    fn drop(&mut self) {
        if let Some(fd) = self.0.take() {
            close_fd(fd);
        }
    }
}

#[cfg(unix)]
fn open_pty(cols: u16, rows: u16) -> AppResult<(i32, i32)> {
    // SAFETY: No memory is borrowed; the returned descriptor is checked before use.
    let master = unsafe { libc::posix_openpt(libc::O_RDWR | libc::O_NOCTTY) };
    if master < 0 {
        return Err(os_err("Failed to open terminal").into());
    }
    // SAFETY: `master` is a valid descriptor returned by `posix_openpt`.
    if unsafe { libc::grantpt(master) } != 0 || unsafe { libc::unlockpt(master) } != 0 {
        close_fd(master);
        return Err(os_err("Failed to unlock terminal").into());
    }
    let name = slave_name(master).inspect_err(|_| {
        close_fd(master);
    })?;
    // SAFETY: `name` is a NUL-terminated C string that outlives the call.
    let slave = unsafe { libc::open(name.as_ptr(), libc::O_RDWR | libc::O_NOCTTY) };
    if slave < 0 {
        close_fd(master);
        return Err(os_err("Failed to open terminal slave").into());
    }
    if let Err(err) = resize_fd(master, cols, rows) {
        close_fd(master);
        close_fd(slave);
        return Err(err);
    }
    Ok((master, slave))
}

#[cfg(unix)]
fn slave_name(master: i32) -> AppResult<std::ffi::CString> {
    let mut buf = vec![0 as libc::c_char; 64];
    // SAFETY: `buf` is a live, correctly sized writable slice for the duration of the call.
    let ret = unsafe { libc::ptsname_r(master, buf.as_mut_ptr(), buf.len()) };
    if ret != 0 {
        return Err(os_err("Failed to resolve terminal name").into());
    }
    let last = buf.len() - 1;
    buf[last] = 0;
    // SAFETY: `ptsname_r`/`getpwuid_r` wrote a NUL-terminated string into the buffer first.
    Ok(unsafe { std::ffi::CStr::from_ptr(buf.as_ptr()) }.to_owned())
}

#[cfg(unix)]
fn resize_fd(fd: i32, cols: u16, rows: u16) -> AppResult<()> {
    let size = libc::winsize {
        ws_row: rows,
        ws_col: cols,
        ws_xpixel: 0,
        ws_ypixel: 0,
    };
    // SAFETY: `fd` is an open terminal descriptor and `size` is a live `winsize` local.
    if unsafe { libc::ioctl(fd, libc::TIOCSWINSZ, &size) } != 0 {
        return Err(os_err("Failed to resize terminal").into());
    }
    Ok(())
}

#[cfg(unix)]
fn dup_master(fd: i32, pid: u32, child: &mut std::process::Child) -> AppResult<std::fs::File> {
    use std::os::unix::io::FromRawFd;

    match dup_fd(fd) {
        // SAFETY: The descriptor is fresh and owned exclusively here; `File` closes it exactly once.
        Ok(fd) => Ok(unsafe { std::fs::File::from_raw_fd(fd) }),
        Err(error) => {
            terminate(pid);
            let _ = child.kill();
            let _ = child.wait();
            Err(error)
        }
    }
}

#[cfg(unix)]
fn dup_fd(fd: i32) -> AppResult<i32> {
    // SAFETY: The source descriptor is open at the call; `dup` returns a fresh owned descriptor.
    let next = unsafe { libc::dup(fd) };
    if next < 0 {
        return Err(os_err("Failed to duplicate terminal").into());
    }
    Ok(next)
}

#[cfg(unix)]
fn dup_stdio(fd: i32) -> AppResult<std::process::Stdio> {
    use std::os::unix::io::FromRawFd;
    let next = dup_fd(fd)?;
    // SAFETY: `dup` returned a fresh descriptor that `Stdio` now owns exclusively.
    Ok(unsafe { std::process::Stdio::from_raw_fd(next) })
}

#[cfg(unix)]
fn set_cloexec(fd: i32) {
    // SAFETY: Arguments are valid for this platform call and no caller memory is retained after return.
    unsafe {
        let flags = libc::fcntl(fd, libc::F_GETFD);
        if flags >= 0 {
            libc::fcntl(fd, libc::F_SETFD, flags | libc::FD_CLOEXEC);
        }
    }
}

#[cfg(unix)]
fn close_fd(fd: i32) {
    if fd >= 0 {
        // SAFETY: Arguments are valid for this platform call and no caller memory is retained after return.
        unsafe {
            libc::close(fd);
        }
    }
}

#[cfg(unix)]
fn os_err(ctx: &str) -> String {
    format!("{ctx}: {}", std::io::Error::last_os_error())
}

fn emit_pty_data(app: &AppHandle, id: &str, pid: u32, bytes: &[u8]) {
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
fn pty_should_flush(buffered: usize, since: Duration) -> bool {
    buffered >= READ_CHUNK || since >= PTY_COALESCE
}

#[cfg(unix)]
fn wait_readable(fd: i32, timeout: Duration) -> bool {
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

#[cfg(unix)]
fn foreground_label(master_fd: i32, shell_pid: u32) -> Option<String> {
    let mut pgrp: libc::pid_t = 0;
    // SAFETY: `fd` is an open terminal descriptor and `pgrp` is a live, correctly typed local.
    if unsafe { libc::ioctl(master_fd, libc::TIOCGPGRP, &mut pgrp) } != 0 {
        return None;
    }
    let pid = pgrp;
    // An idle shell owns the foreground; settle that before any lookup.
    if pid <= 0 || i32::try_from(shell_pid).is_ok_and(|shell| pid == shell) {
        return None;
    }
    let label = process_label(pid)?;
    if is_shell_name(&label) {
        return None;
    }
    Some(label)
}

#[cfg(unix)]
fn process_label(pid: i32) -> Option<String> {
    if let Some(label) = proc_cmdline_label(pid) {
        return Some(label);
    }
    ps_label(pid)
}

/// The same argv `ps -o args=` prints, read without forking a process.
fn proc_cmdline_label(pid: i32) -> Option<String> {
    let raw = std::fs::read(format!("/proc/{pid}/cmdline")).ok()?;
    let args = String::from_utf8_lossy(&raw).replace('\0', " ");
    command_label(args.trim())
}

#[cfg(unix)]
fn ps_label(pid: i32) -> Option<String> {
    use std::process::Command;
    let output = Command::new("ps")
        .args(["-p", &pid.to_string(), "-o", "args="])
        .output()
        .ok()?;
    if !output.status.success() {
        return None;
    }
    let raw = String::from_utf8_lossy(&output.stdout);
    let args = raw.trim();
    if args.is_empty() {
        return None;
    }
    command_label(args)
}

#[cfg(unix)]
fn command_label(args: &str) -> Option<String> {
    let parts: Vec<&str> = args.split_whitespace().collect();
    if parts.is_empty() {
        return None;
    }
    let exe = parts[0];
    let base = std::path::Path::new(exe)
        .file_name()
        .and_then(|name| name.to_str())?;
    if is_interpreter(base) {
        for part in parts.iter().skip(1) {
            if part.starts_with('-') {
                continue;
            }
            let name = std::path::Path::new(part)
                .file_name()
                .and_then(|name| name.to_str())?;
            if !name.starts_with('-') {
                return Some(name.to_string());
            }
        }
    }
    Some(base.to_string())
}

#[cfg(unix)]
fn is_interpreter(name: &str) -> bool {
    matches!(
        name,
        "node" | "nodejs" | "python" | "python3" | "ruby" | "deno" | "bun"
    )
}

#[cfg(unix)]
fn is_shell_name(name: &str) -> bool {
    matches!(
        name,
        "zsh" | "bash" | "sh" | "fish" | "nu" | "dash" | "ksh" | "tcsh" | "zsh5"
    )
}

#[cfg(all(test, unix))]
mod label_tests {
    use super::*;

    #[test]
    fn command_label_prefers_cli_over_interpreter() {
        assert_eq!(
            command_label("node /usr/local/bin/npm run build"),
            Some("npm".into())
        );
        assert_eq!(command_label("cargo build"), Some("cargo".into()));
    }

    #[test]
    fn proc_cmdline_labels_a_live_process() {
        assert!(proc_cmdline_label(std::process::id() as i32).is_some());
    }

    #[test]
    fn shell_names_are_ignored() {
        assert!(is_shell_name("zsh"));
        assert!(!is_shell_name("npm"));
    }
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;

    #[test]
    fn login_args_for_common_shells() {
        assert_eq!(login_args("/bin/zsh"), &["-l"]);
        assert_eq!(login_args("/bin/bash"), &["-l"]);
        assert_eq!(login_args("/usr/bin/fish"), &["-l"]);
        assert_eq!(login_args("/usr/local/bin/nu"), &[] as &[&str]);
    }

    #[test]
    fn usable_shell_rejects_missing_and_stub_shells() {
        assert!(!usable_shell(""));
        assert!(!usable_shell("zsh"));
        assert!(!usable_shell("/definitely/not/a/shell"));
        assert!(!usable_shell("/sbin/nologin"));
        assert!(!usable_shell("/usr/sbin/nologin"));
        assert!(!usable_shell("/bin/false"));
        assert!(usable_shell("/bin/sh"));
    }

    #[test]
    fn usable_shell_rejects_non_executable_files() {
        use std::os::unix::fs::PermissionsExt;

        let dir = std::env::temp_dir().join(format!("kernelcode-shell-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let plain = dir.join("plain");
        std::fs::write(&plain, b"#!/bin/sh\n").unwrap();

        assert!(!usable_shell(plain.to_str().unwrap()));

        let mut perms = std::fs::metadata(&plain).unwrap().permissions();
        perms.set_mode(0o755);
        std::fs::set_permissions(&plain, perms).unwrap();
        assert!(usable_shell(plain.to_str().unwrap()));

        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn pty_flush_waits_for_a_full_chunk_or_the_coalesce_window() {
        assert!(!pty_should_flush(1, Duration::from_millis(1)));
        assert!(pty_should_flush(READ_CHUNK, Duration::from_millis(1)));
        assert!(pty_should_flush(1, PTY_COALESCE));
    }

    #[test]
    fn remove_if_pid_ignores_a_replaced_session() {
        let host = PtyHost::new();
        host.insert(
            "term".into(),
            Arc::new(LivePty {
                cwd: std::path::PathBuf::from("/test"),
                writer: Mutex::new(mpsc::sync_channel(1).0),
                master_fd: Mutex::new(-1),
                closed: AtomicBool::new(false),
                pid: 42,
            }),
        );
        assert!(host.remove_if_pid("term", 7).is_none());
        assert!(host.get("term").is_some());
        assert!(host.remove_if_pid("term", 42).is_some());
        assert!(host.get("term").is_none());
    }

    /// Writes 4 MiB through the writer thread (channel → fd) against a real
    /// PTY, raw mode, with a slave-side drain, and times the loop: the same
    /// workload the synchronous bench measured on the direct path. Prints
    /// `pty-write-bench: <ms> (<MiB/s>)` under `--nocapture`.
    #[test]
    fn pty_write_bench_throughput() {
        use std::os::unix::io::FromRawFd;

        const TOTAL: usize = 4 * 1024 * 1024;
        let (master, slave) = open_pty(120, 40).expect("open pty");
        // SAFETY: All-zero is a valid `passwd` representation; fields are read only after a successful lookup.
        let mut termios: libc::termios = unsafe { std::mem::zeroed() };
        // SAFETY: `termios` is a live, correctly typed struct and `master` is an open terminal fd.
        assert_eq!(unsafe { libc::tcgetattr(master, &mut termios) }, 0);
        // SAFETY: `termios` is a live, correctly typed struct for the open terminal descriptor.
        unsafe { libc::cfmakeraw(&mut termios) };
        assert_eq!(
            // SAFETY: `termios` is fully initialized and `master` is an open terminal fd.
            unsafe { libc::tcsetattr(master, libc::TCSANOW, &termios) },
            0
        );
        let reader = thread::spawn(move || {
            // SAFETY: The descriptor is fresh and owned exclusively here; `File` closes it exactly once.
            let mut file = unsafe { std::fs::File::from_raw_fd(slave) };
            let mut buf = vec![0_u8; READ_CHUNK];
            let mut seen = 0_usize;
            while seen < TOTAL {
                match file.read(&mut buf) {
                    Ok(0) => break,
                    Ok(n) => seen += n,
                    Err(_) => break,
                }
            }
            seen
        });

        // SAFETY: The descriptor is fresh and owned exclusively here; `File` closes it exactly once.
        let writer_file = unsafe { std::fs::File::from_raw_fd(dup_fd(master).unwrap()) };
        let (serializer, write_rx) = mpsc::sync_channel::<Vec<u8>>(WRITE_QUEUE);
        thread::spawn(move || {
            let mut file = writer_file;
            for chunk in write_rx {
                if file.write_all(&chunk).and_then(|_| file.flush()).is_err() {
                    break;
                }
            }
        });
        let live = Arc::new(LivePty {
            cwd: std::path::PathBuf::from("/test"),
            writer: Mutex::new(serializer),
            master_fd: Mutex::new(master),
            closed: AtomicBool::new(false),
            pid: std::process::id(),
        });

        let data = vec![0x61_u8; TOTAL];
        let started = Instant::now();
        // Mirrors pty_write's submission loop: one lock, chunked sends; the
        // timing covers submit to acknowledged fd drain on the slave side.
        let submit = live.writer.lock().expect("pty writer lock poisoned");
        for chunk in data.chunks(WRITE_CHUNK) {
            submit.send(chunk.to_vec()).unwrap();
        }
        drop(submit);
        // Wait for the writer thread to see the closed channel and flush.
        while !reader.is_finished() {
            thread::sleep(Duration::from_millis(2));
            if Instant::now() - started > Duration::from_secs(30) {
                break;
            }
        }
        let elapsed = started.elapsed();

        assert_eq!(reader.join().unwrap(), TOTAL);
        let ms = elapsed.as_millis();
        let mibs = (TOTAL as f64 / 1024.0 / 1024.0) / elapsed.as_secs_f64();
        println!("pty-write-bench: {ms}ms ({mibs:.1} MiB/s)");
        close_fd(master);
        // The dup disappears with the owning thread's end of the loop.
        thread::sleep(Duration::from_millis(50));
    }

    /// A full queue blocks the submitter (backpressure), a dead writer never
    /// blocks a send forever, and submissions keep their order end to end.
    #[test]
    fn pty_write_channel_preserves_order_and_bounds_memory() {
        // Backpressure: with a two-slot queue and no consumer, the third
        // submit blocks until the receiver goes away, then errors.
        let (tx, rx) = mpsc::sync_channel::<Vec<u8>>(2);
        tx.send(vec![1]).unwrap();
        tx.send(vec![2]).unwrap();
        let (ready_tx, ready_rx) = mpsc::channel();
        let (done_tx, done_rx) = mpsc::channel();
        thread::spawn(move || {
            ready_tx.send(()).unwrap();
            // Blocks: the queue is full and nobody is draining it.
            let _stuck = tx.send(vec![3]);
            done_tx.send(()).unwrap();
        });
        ready_rx.recv().unwrap();
        thread::sleep(Duration::from_millis(30));
        assert!(
            done_rx.try_recv().is_err(),
            "a full queue must block the submitter"
        );
        drop(rx);
        thread::sleep(Duration::from_millis(30));
        assert!(
            done_rx.try_recv().is_ok(),
            "the blocked submit must error when the writer is gone"
        );

        // Order: five payloads through a two-slot queue with a draining
        // writer arrive one by one, in submission order.
        let (tx, rx) = mpsc::sync_channel::<Vec<u8>>(2);
        let seen = Arc::new(Mutex::new(Vec::new()));
        let seen_writer = seen.clone();
        let writer = thread::spawn(move || {
            for chunk in rx {
                seen_writer.lock().unwrap().push(chunk[0]);
            }
        });
        for value in 1..=5_u8 {
            tx.send(vec![value]).unwrap();
        }
        drop(tx);
        writer.join().unwrap();
        assert_eq!(
            *seen.lock().unwrap(),
            vec![1, 2, 3, 4, 5],
            "the writer thread must deliver submissions in order"
        );
    }
}
