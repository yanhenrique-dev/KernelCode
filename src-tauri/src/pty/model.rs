//! Live session state: the host map, one writer queue per terminal and the
//! payloads the reader and waiter threads announce.

use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc;
use std::sync::{Arc, Mutex};

use serde::Serialize;

use super::fd::close_fd;
use super::signals::{foreground_pgrp, hangup, hangup_pgrp, kill_pgrp};

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub(super) struct PtyData {
    pub(super) id: String,
    pub(super) data: String,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub(super) struct PtyExit {
    pub(super) id: String,
    pub(super) code: Option<i32>,
}

pub(super) struct LivePty {
    pub(super) cwd: std::path::PathBuf,
    /// Submit queue to the session's writer thread. Bounded, so a stalled
    /// shell applies backpressure instead of queueing without a limit.
    pub(super) writer: Mutex<mpsc::SyncSender<Vec<u8>>>,
    /// The original master descriptor. Every ioctl holds this lock for its
    /// duration, so `close_live` cannot close it under a poll/resize that
    /// already resolved the Arc.
    pub(super) master_fd: Mutex<i32>,
    pub(super) pid: u32,
    pub(super) closed: AtomicBool,
}

impl LivePty {
    /// Run `op` with the master fd while holding its lock. `None` means the
    /// terminal was closed and callers must report it as no longer running.
    pub(super) fn with_master<T>(&self, op: impl FnOnce(i32) -> T) -> Option<T> {
        let fd = *self.master_fd.lock().expect("pty master fd lock poisoned");
        if fd < 0 {
            return None;
        }
        Some(op(fd))
    }
}

/// Close a PTY master once. The reader thread keeps a dup, so the original
/// descriptor may be closed while another command still has the ID cached.
pub(super) fn close_live(live: &LivePty) {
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

    pub(super) fn insert(&self, id: String, live: Arc<LivePty>) -> Option<Arc<LivePty>> {
        self.sessions
            .lock()
            .expect("pty session map lock poisoned")
            .insert(id, live)
    }

    pub(super) fn get(&self, id: &str) -> Option<Arc<LivePty>> {
        self.sessions
            .lock()
            .expect("pty session map lock poisoned")
            .get(id)
            .cloned()
    }

    pub(super) fn remove(&self, id: &str) -> Option<Arc<LivePty>> {
        self.sessions
            .lock()
            .expect("pty session map lock poisoned")
            .remove(id)
    }

    pub(super) fn remove_if_pid(&self, id: &str, pid: u32) -> Option<Arc<LivePty>> {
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
        // Resolve each foreground group before the shell is hung up or the
        // master closes: once the session leader dies `TIOCGPGRP` reads 0, and
        // after `close_live` there is no descriptor left to ask. The job may
        // ignore HUP/TERM and runs in its own group that `terminate_all` never
        // reaches, so this pgrp is the only handle on it.
        #[cfg(unix)]
        let mut foreground: Vec<libc::pid_t> = Vec::new();
        for live in kids {
            #[cfg(unix)]
            {
                let pgrp = live.with_master(foreground_pgrp).flatten();
                hangup(live.pid);
                if let Some(pgrp) = pgrp {
                    hangup_pgrp(pgrp);
                    foreground.push(pgrp);
                }
                close_live(&live);
            }
        }
        // Quit and `Drop` both exit the process, so the SIGKILL has to land
        // before this returns. `terminate`'s detached escalate thread never gets
        // to run, and every shell is its own `setsid` session that outlives us.
        crate::harness::terminate_all(&pids);
        // `terminate_all` only reaches each shell's group. The foreground jobs
        // were moved to their own group, so kill them here, synchronously:
        // this is the step that guarantees quit leaves no orphan.
        #[cfg(unix)]
        for pgrp in foreground {
            kill_pgrp(pgrp);
        }
    }
}

impl Drop for PtyHost {
    fn drop(&mut self) {
        self.kill_all();
    }
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PtyStatus {
    pub(super) foreground: Option<String>,
}
