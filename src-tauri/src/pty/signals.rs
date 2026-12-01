//! POSIX process-group handling: the hangup a closing shell expects, its
//! SIGKILL escalation and the terminal foreground job.

use std::thread;
use std::time::Duration;

#[cfg(unix)]
const KILL_ESCALATE: Duration = Duration::from_secs(1);

/// Read the terminal's foreground process group. `None` covers a failed
/// `TIOCGPGRP` (no controlling terminal, or the session already hung up) and
/// the reserved group ids `0` and `1`, which must never be signalled.
#[cfg(unix)]
pub(super) fn foreground_pgrp(master_fd: i32) -> Option<i32> {
    let mut pgrp: libc::pid_t = 0;
    // SAFETY: `fd` is an open terminal descriptor and `pgrp` is a live, correctly typed local.
    if unsafe { libc::ioctl(master_fd, libc::TIOCGPGRP, &mut pgrp) } != 0 || pgrp <= 1 {
        return None;
    }
    Some(pgrp)
}

/// Reject groups a signal must never target: the reserved ids and our own
/// group, so a stale or recycled pgrp cannot take the app down with the job.
#[cfg(unix)]
fn safe_pgrp(pgrp: libc::pid_t) -> Option<libc::pid_t> {
    // SAFETY: `getpgrp` takes no arguments and cannot fail.
    let own = unsafe { libc::getpgrp() };
    (pgrp > 1 && pgrp != own).then_some(pgrp)
}

/// Courtesy HUP/TERM before the guaranteed kill; the caller owns escalation.
#[cfg(unix)]
pub(super) fn hangup_pgrp(pgrp: libc::pid_t) {
    let Some(pgrp) = safe_pgrp(pgrp) else {
        return;
    };
    // SAFETY: `pgrp` was validated positive and different from our own group, so
    // `-pgrp` names a real group and is never the special `-1`; `kill` retains
    // no memory after return.
    unsafe {
        libc::kill(-pgrp, libc::SIGHUP);
        libc::kill(-pgrp, libc::SIGTERM);
    }
}

/// Synchronous SIGKILL for a group collected while its master was still open.
/// `PtyHost::kill_all` calls it before returning: a detached escalation thread
/// does not survive quit, and the foreground job lives in its own group.
#[cfg(unix)]
pub(super) fn kill_pgrp(pgrp: libc::pid_t) {
    let Some(pgrp) = safe_pgrp(pgrp) else {
        return;
    };
    // SAFETY: `pgrp` was validated positive and different from our own group, so
    // `-pgrp` names a real group and is never the special `-1`; `kill` retains
    // no memory after return.
    unsafe {
        libc::kill(-pgrp, libc::SIGKILL);
    }
}

/// Interactive job control puts the foreground job in its own process group.
/// Signalling only the shell's group leaves `nohup`/trap-HUP jobs alive with
/// the PTY slave open, so the reader never reaches EOF.
#[cfg(unix)]
pub(super) fn hangup_foreground(master_fd: i32) {
    let Some(pgrp) = foreground_pgrp(master_fd).and_then(safe_pgrp) else {
        return;
    };
    hangup_pgrp(pgrp);
    thread::spawn(move || {
        thread::sleep(KILL_ESCALATE);
        kill_pgrp(pgrp);
    });
}

#[cfg(unix)]
pub(super) fn hangup(pid: u32) {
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

pub(super) fn terminate(pid: u32) {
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
