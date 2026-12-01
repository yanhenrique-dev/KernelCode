//! POSIX process-group handling: the hangup a closing shell expects, its
//! SIGKILL escalation and the terminal foreground job.

use std::thread;
use std::time::Duration;

#[cfg(unix)]
const KILL_ESCALATE: Duration = Duration::from_secs(1);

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
pub(super) fn hangup_foreground(master_fd: i32) {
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
