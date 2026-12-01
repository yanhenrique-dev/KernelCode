//! `/proc` parsing and process snapshots.
//!
//! The stat fields here are the same ones ownership checks and the snapshot
//! trust; there is a single parser so they cannot drift apart.

use std::collections::{HashMap, HashSet};
use std::sync::OnceLock;

use crate::error::AppResult;

use super::model::Process;

/// Kernel process birth time prevents PID reuse from authorizing a stop.
pub(crate) fn identity(pid: u32) -> Option<String> {
    let stat = std::fs::read_to_string(format!("/proc/{pid}/stat")).ok()?;
    Some(format!("{pid}:{}", parse_stat(&stat)?.starttime))
}

/// A /proc walk beats spawning ps: no child process, no PATH dependence,
/// and the parse is the same one identity() and live_descendant() trust.
pub(super) fn process_snapshot() -> AppResult<HashMap<u32, Process>> {
    static CLK: OnceLock<u64> = OnceLock::new();
    static PAGE: OnceLock<u64> = OnceLock::new();
    // SAFETY: `sysconf` takes only an enum value and returns a scalar.
    let clk = *CLK.get_or_init(|| unsafe { libc::sysconf(libc::_SC_CLK_TCK) }.max(1) as u64);
    // SAFETY: `sysconf` takes only an enum value and returns a scalar.
    let page = *PAGE.get_or_init(|| unsafe { libc::sysconf(libc::_SC_PAGESIZE) }.max(1) as u64);
    let uptime: f64 = std::fs::read_to_string("/proc/uptime")
        .ok()
        .and_then(|content| content.split_whitespace().next()?.parse().ok())
        .unwrap_or(0.0);
    let entries = std::fs::read_dir("/proc").map_err(|error| error.to_string())?;
    let mut processes = HashMap::new();
    for entry in entries.flatten() {
        let Ok(pid) = entry.file_name().to_string_lossy().parse::<u32>() else {
            continue;
        };
        // A process can die between the read_dir and these reads; skip it.
        let Ok(raw) = std::fs::read_to_string(format!("/proc/{pid}/stat")) else {
            continue;
        };
        let Some(stat) = parse_stat(&raw) else {
            continue;
        };
        let cmdline = match std::fs::read_to_string(format!("/proc/{pid}/cmdline")) {
            // Arguments are NUL-separated; a single trailing NUL is just argv[0].
            Ok(raw) => raw.trim_end_matches('\0').to_string(),
            Err(_) => String::new(),
        };
        let kernel = cmdline.is_empty();
        let command = if kernel {
            stat.comm.to_string()
        } else {
            cmdline.replace('\0', " ")
        };
        let name = if kernel {
            stat.comm.to_string()
        } else {
            cmdline
                .split('\0')
                .next()
                .and_then(|arg| arg.rsplit('/').next())
                .filter(|name| !name.is_empty())
                .unwrap_or(stat.comm)
                .to_string()
        };
        // ps-style %cpu: lifetime CPU time over lifetime, not a delta window.
        let elapsed = uptime - stat.starttime as f64 / clk as f64;
        let cpu = if elapsed > 0.0 {
            100.0 * (stat.utime + stat.stime) as f64 / clk as f64 / elapsed
        } else {
            0.0
        };
        processes.insert(
            pid,
            Process {
                pid,
                parent: stat.ppid,
                name,
                command,
                cpu,
                memory: stat.rss_pages.saturating_mul(page),
                kernel,
            },
        );
    }
    Ok(processes)
}

/// Fields from /proc/<pid>/stat needed for ownership checks and snapshots.
/// The comm field (2) can hold spaces and parentheses, so parsing starts
/// after the LAST ')' and the remaining fields are read from there.
pub(super) struct StatFields<'a> {
    pub(super) comm: &'a str,
    pub(super) ppid: u32,
    pub(super) utime: u64,
    pub(super) stime: u64,
    pub(super) starttime: u64,
    pub(super) rss_pages: u64,
}

pub(super) fn parse_stat(stat: &str) -> Option<StatFields<'_>> {
    let close = stat.rfind(')')?;
    let open = stat.find('(')?;
    // A malformed record must not make `stat[open + 1..close]` panic.
    if open >= close {
        return None;
    }
    let comm = &stat[open + 1..close];
    // tail[0] is field 3 (state); field N is tail[N - 3].
    let tail: Vec<&str> = stat[close + 1..].split_whitespace().collect();
    if tail.len() < 22 {
        return None;
    }
    Some(StatFields {
        comm,
        ppid: tail[1].parse().ok()?,
        utime: tail[11].parse().ok()?,
        stime: tail[12].parse().ok()?,
        starttime: tail[19].parse().ok()?,
        rss_pages: tail[21].parse().ok()?,
    })
}

pub(super) fn live_descendant(pid: u32, ancestor: u32, stamp: &str) -> bool {
    let mut current = pid;
    let mut seen = HashSet::new();
    while current > 1 && seen.insert(current) {
        if current == ancestor {
            return identity(ancestor).as_deref() == Some(stamp);
        }
        let Ok(raw) = std::fs::read_to_string(format!("/proc/{current}/stat")) else {
            return false;
        };
        let Some(stat) = parse_stat(&raw) else {
            return false;
        };
        current = stat.ppid;
    }
    false
}
