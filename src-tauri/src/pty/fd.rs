//! Descriptor ownership and pty allocation: every early return from the spawn
//! path must close each descriptor exactly once.

use crate::error::AppResult;

use super::signals::terminate;

/// Owns a raw descriptor until the spawn path either hands it to the child
/// or stores it in `LivePty`; every early return closes it exactly once.
#[cfg(unix)]
pub(super) struct FdGuard(Option<i32>);

#[cfg(unix)]
impl FdGuard {
    pub(super) fn new(fd: i32) -> Self {
        Self(Some(fd))
    }

    pub(super) fn fd(&self) -> i32 {
        self.0.unwrap_or(-1)
    }

    pub(super) fn into_raw(mut self) -> i32 {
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
pub(super) fn open_pty(cols: u16, rows: u16) -> AppResult<(i32, i32)> {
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
pub(super) fn resize_fd(fd: i32, cols: u16, rows: u16) -> AppResult<()> {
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
pub(super) fn dup_master(
    fd: i32,
    pid: u32,
    child: &mut std::process::Child,
) -> AppResult<std::fs::File> {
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
pub(super) fn dup_fd(fd: i32) -> AppResult<i32> {
    // SAFETY: The source descriptor is open at the call; `dup` returns a fresh owned descriptor.
    let next = unsafe { libc::dup(fd) };
    if next < 0 {
        return Err(os_err("Failed to duplicate terminal").into());
    }
    Ok(next)
}

#[cfg(unix)]
pub(super) fn dup_stdio(fd: i32) -> AppResult<std::process::Stdio> {
    use std::os::unix::io::FromRawFd;
    let next = dup_fd(fd)?;
    // SAFETY: `dup` returned a fresh descriptor that `Stdio` now owns exclusively.
    Ok(unsafe { std::process::Stdio::from_raw_fd(next) })
}

#[cfg(unix)]
pub(super) fn set_cloexec(fd: i32) {
    // SAFETY: Arguments are valid for this platform call and no caller memory is retained after return.
    unsafe {
        let flags = libc::fcntl(fd, libc::F_GETFD);
        if flags >= 0 {
            libc::fcntl(fd, libc::F_SETFD, flags | libc::FD_CLOEXEC);
        }
    }
}

#[cfg(unix)]
pub(super) fn close_fd(fd: i32) {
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
