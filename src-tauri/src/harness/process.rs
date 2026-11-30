use super::{thread, Command, Duration, HashMap, Instant, Path};

pub(crate) const KILL_ESCALATE: Duration = Duration::from_secs(2);
/// Quit and `Drop` cannot wait on a detached escalate thread — the process
/// exits first and isolated harness groups stay behind as PID-1 orphans.
pub(crate) const KILL_ALL_GRACE: Duration = Duration::from_millis(300);
pub(crate) const KILL_ALL_KILL_WAIT: Duration = Duration::from_millis(150);
pub(crate) const HARNESS_PARENT_ENV: &str = "KERNELCODE_HARNESS_PARENT";

/// An interactive shell has to source the user's whole rc file; nvm alone can
/// take a second.
pub(crate) const LOGIN_SHELL_TIMEOUT: Duration = Duration::from_secs(5);

/// A spawn that was cancelled mid-fork. The session it was starting is already
/// gone or already replaced, so callers must not register this child.
pub(crate) const SPAWN_CANCELLED: &str = "Harness start was cancelled";

/// Its own process group, so one signal reaches the whole tree, plus the
/// marker a later launch reads to recognise what this run left behind. Every
/// harness spawn goes through here, probes included: a `--help` probe that
/// hangs is a `node` process too, and an unmarked one is unreapable.
pub(crate) fn isolate_child(cmd: &mut Command) {
    crate::background_work::configure_child(cmd);
    cmd.env(HARNESS_PARENT_ENV, std::process::id().to_string());
    use std::os::unix::process::CommandExt;
    cmd.process_group(0);
    // A crash must not leave agents running under PID 1. PR_SET_PDEATHSIG
    // follows the *thread* that forks, so this covers every app thread that
    // lives as long as the process; the HARNESS_PARENT_ENV marker still lets
    // the next boot reap anything a replaced thread left behind.
    // Never cast unchecked: a pid above `pid_t::MAX` would wrap negative and
    // make the `getppid` check target a different process.
    let Ok(parent) = libc::pid_t::try_from(std::process::id()) else {
        return;
    };
    // SAFETY: `pre_exec` runs after fork in the child, so the closure must be
    // async-signal-safe. It only calls `prctl`/`getppid` and builds an errno
    // `io::Error` (no allocation, no locks, no std::env, no callbacks) and
    // captures a single `Copy` pid. Nothing from the parent is retained.
    unsafe {
        cmd.pre_exec(move || {
            if libc::prctl(libc::PR_SET_PDEATHSIG, libc::SIGTERM) != 0 {
                return Err(std::io::Error::last_os_error());
            }
            // The parent may have died between fork and prctl; arming the
            // signal after that point would never fire.
            if libc::getppid() != parent {
                return Err(std::io::Error::from_raw_os_error(libc::ESRCH));
            }
            Ok(())
        });
    }
}

pub(crate) fn spawn_managed(cmd: &mut Command) -> std::io::Result<std::process::Child> {
    spawn_retrying_text_file_busy(cmd)
}

/// Linux refuses to `execve` a file that any process holds open for writing,
/// and whether one does is not ours to decide: a sibling thread's spawn
/// inherits our write handles for the moment before it execs its own program.
/// So a binary written seconds ago — a CLI mid-upgrade, or a `--version` probe
/// of a path the user just pointed us at — can be briefly unrunnable rather
/// than wrong, and reporting it as invalid is the wrong answer.
#[cfg(unix)]
pub(crate) fn spawn_retrying_text_file_busy(
    cmd: &mut Command,
) -> std::io::Result<std::process::Child> {
    const ATTEMPTS: u32 = 4;
    for attempt in 1..ATTEMPTS {
        match cmd.spawn() {
            Err(e) if is_text_file_busy(&e) => thread::sleep(Duration::from_millis(20) * attempt),
            settled => return settled,
        }
    }
    cmd.spawn()
}

#[cfg(unix)]
pub(crate) fn is_text_file_busy(error: &std::io::Error) -> bool {
    error.raw_os_error() == Some(libc::ETXTBSY)
}

pub(crate) fn terminate(pid: u32) {
    terminate_after(pid, KILL_ESCALATE);
}

pub(crate) fn terminate_after(pid: u32, escalate: Duration) {
    if pid == 0 || pid == 1 {
        return;
    }
    signal_tree(pid, TreeSignal::Term);
    thread::spawn(move || {
        thread::sleep(escalate);
        if tree_alive(pid) {
            signal_tree(pid, TreeSignal::Kill);
        }
    });
}

/// SIGTERM every tree, then SIGKILL whatever is still standing, before return.
pub(crate) fn terminate_all(pids: &[u32]) {
    let pids: Vec<u32> = pids.iter().copied().filter(|pid| *pid > 1).collect();
    if pids.is_empty() {
        return;
    }
    for pid in &pids {
        signal_tree(*pid, TreeSignal::Term);
    }
    wait_until_dead(&pids, Instant::now() + KILL_ALL_GRACE);
    let remaining: Vec<u32> = pids
        .iter()
        .copied()
        .filter(|pid| tree_alive(*pid))
        .collect();
    if remaining.is_empty() {
        return;
    }
    for pid in &remaining {
        signal_tree(*pid, TreeSignal::Kill);
    }
    wait_until_dead(&remaining, Instant::now() + KILL_ALL_KILL_WAIT);
}

/// The thread that owns each `Child` reaps it, so a killed leader stops
/// answering `kill(pid, 0)` within a poll or two. Reaping here instead would
/// race that thread for the exit status and free the pid while we still signal
/// it.
pub(crate) fn wait_until_dead(pids: &[u32], until: Instant) {
    while Instant::now() < until {
        if pids.iter().all(|pid| !tree_alive(*pid)) {
            return;
        }
        thread::sleep(Duration::from_millis(20));
    }
}

pub(crate) enum TreeSignal {
    Term,
    Kill,
}

/// `pid_t` is `i32` on Linux. A `u32` above `i32::MAX` would wrap to a
/// negative value, and `kill(-1, sig)` signals *every* process we can reach —
/// including, via `-ipid`, a group we never spawned. Pids reaching this module
/// can come from `/proc/<pid>/environ` of a foreign process, so never cast
/// unchecked.
fn signal_pid(pid: u32) -> Option<libc::pid_t> {
    let pid = libc::pid_t::try_from(pid).ok()?;
    (pid > 0).then_some(pid)
}

pub(crate) fn signal_tree(pid: u32, signal: TreeSignal) {
    let Some(ipid) = signal_pid(pid) else {
        return;
    };
    let sig = match signal {
        TreeSignal::Term => libc::SIGTERM,
        TreeSignal::Kill => libc::SIGKILL,
    };
    // SAFETY: `kill` takes only integer arguments and has no memory-safety
    // preconditions: a stale or nonexistent pid/group fails with ESRCH. `ipid`
    // is positive and validated above, so `-ipid` is a real group id, never
    // `-1` (which would signal all processes). No pointer is passed or kept.
    unsafe {
        // Every child is isolated with process_group(0), so its pid is the
        // stable group id even after the leader exits. Signal the group
        // first; looking it up through a dead leader loses descendants
        // that ignored SIGTERM and prevents the SIGKILL escalation.
        libc::kill(-ipid, sig);
        libc::kill(ipid, sig);
    }
}

pub(crate) fn tree_alive(pid: u32) -> bool {
    let Some(ipid) = signal_pid(pid) else {
        return false;
    };
    // SAFETY: `kill` has no memory-safety contract; an invalid pid or group
    // fails with ESRCH instead of touching memory. `ipid` is a validated
    // positive `pid_t`, so `-ipid` cannot become the special value `-1`.
    unsafe { libc::kill(ipid, 0) == 0 || libc::kill(-ipid, 0) == 0 }
}

pub(crate) fn process_alive(pid: u32) -> bool {
    let Some(pid) = signal_pid(pid) else {
        return false;
    };
    // SAFETY: `kill` has no memory-safety contract; an invalid pid fails with
    // ESRCH. The validated `pid` is positive, so this is never `kill(-1, 0)`.
    unsafe { libc::kill(pid, 0) == 0 }
}

#[cfg(any(unix, test))]
#[derive(Debug, Clone)]
pub(crate) struct ProcessSnapshot {
    pub(crate) pid: u32,
    pub(crate) ppid: u32,
    pub(crate) args: String,
    pub(crate) harness_parent: Option<u32>,
}

/// Kill harness trees left behind by a previous KernelCode that exited
/// before SIGKILL ran (crash, force-quit, or the detached escalate thread).
/// Off-thread: the sweep shells out to `ps` and then waits on a SIGKILL, and
/// launch would otherwise hold the first window for both. Nothing this run
/// spawns can be caught by it — our own children carry our pid as the marker.
pub(crate) fn reap_orphaned_harness_processes() {
    #[cfg(unix)]
    {
        let our_pid = std::process::id();
        thread::spawn(move || reap_snapshots(&snapshot_processes(), our_pid));
    }
}

#[cfg(unix)]
pub(crate) fn reap_snapshots(rows: &[ProcessSnapshot], our_pid: u32) {
    let pids: Vec<u32> = rows
        .iter()
        .filter(|row| should_reap_process(row, our_pid, process_alive))
        .map(|row| row.pid)
        .collect();
    terminate_all(&pids);
}

#[cfg(any(unix, test))]
pub(crate) fn should_reap_process(
    proc: &ProcessSnapshot,
    our_pid: u32,
    parent_alive: impl Fn(u32) -> bool,
) -> bool {
    if proc.pid == our_pid || proc.pid <= 1 || proc.ppid == our_pid {
        return false;
    }
    if let Some(parent) = proc.harness_parent {
        return looks_like_harness_argv(&proc.args) && parent != our_pid && !parent_alive(parent);
    }
    false
}

/// Argv of an agent CLI we spawned — not a shell, tmux, or `npm start`.
/// Used to decide whose environment is worth opening; the marker still
/// decides what actually dies.
#[cfg(any(unix, test))]
pub(crate) fn looks_like_harness_argv(args: &str) -> bool {
    args.split_whitespace().any(is_harness_argv_token)
}

#[cfg(any(unix, test))]
pub(crate) fn is_harness_argv_token(part: &str) -> bool {
    let name = Path::new(part)
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or(part);
    name == "opencode"
}

pub(crate) fn harness_parent_from_bytes(buf: &[u8]) -> Option<u32> {
    let mut needle = Vec::with_capacity(HARNESS_PARENT_ENV.len() + 1);
    needle.extend_from_slice(HARNESS_PARENT_ENV.as_bytes());
    needle.push(b'=');
    let pos = buf
        .windows(needle.len())
        .position(|chunk| chunk == needle)?;
    let start = pos + needle.len();
    let digits = buf[start..]
        .iter()
        .take_while(|b| b.is_ascii_digit())
        .count();
    std::str::from_utf8(&buf[start..start + digits])
        .ok()?
        .parse()
        .ok()
}

/// List processes by argv, then open environ only for agent CLIs. Linux
/// orphans sit under `systemd --user`, not pid 1, so the marker (not ppid)
/// is what identifies them.
pub(crate) fn snapshot_processes() -> Vec<ProcessSnapshot> {
    snapshot_from_proc()
}

pub(crate) fn snapshot_from_proc() -> Vec<ProcessSnapshot> {
    let Ok(entries) = std::fs::read_dir("/proc") else {
        return Vec::new();
    };
    let mut rows: Vec<ProcessSnapshot> = entries
        .flatten()
        .filter_map(|entry| {
            let pid: u32 = entry.file_name().to_str()?.parse().ok()?;
            let dir = entry.path();
            let cmdline = std::fs::read(dir.join("cmdline")).ok()?;
            if cmdline.is_empty() {
                return None;
            }
            Some(ProcessSnapshot {
                pid,
                ppid: proc_ppid(&dir)?,
                args: String::from_utf8_lossy(&cmdline).replace('\0', " "),
                harness_parent: None,
            })
        })
        .collect();
    attach_markers_from_env(&mut rows);
    rows
}

#[cfg(unix)]
pub(crate) fn attach_markers_from_env(rows: &mut [ProcessSnapshot]) {
    let pids: Vec<u32> = rows
        .iter()
        .filter(|row| row.harness_parent.is_none() && looks_like_harness_argv(&row.args))
        .map(|row| row.pid)
        .collect();
    if pids.is_empty() {
        return;
    }
    let parents = read_harness_parents(&pids);
    for row in rows {
        if row.harness_parent.is_some() {
            continue;
        }
        if let Some(parent) = parents.get(&row.pid).copied() {
            row.harness_parent = Some(parent);
        }
    }
}

#[cfg(test)]
pub(crate) fn parse_ps_pid_command(line: &str) -> Option<(u32, String)> {
    let s = line.trim();
    let pid_end = s.find(char::is_whitespace)?;
    let pid: u32 = s[..pid_end].parse().ok()?;
    let command = s[pid_end..].trim_start();
    if command.is_empty() {
        return None;
    }
    Some((pid, command.to_string()))
}

pub(crate) fn read_harness_parents(pids: &[u32]) -> HashMap<u32, u32> {
    pids.iter()
        .filter_map(|pid| {
            let buf = std::fs::read(format!("/proc/{pid}/environ")).ok()?;
            Some((*pid, harness_parent_from_bytes(&buf)?))
        })
        .collect()
}

pub(crate) fn proc_ppid(dir: &Path) -> Option<u32> {
    parse_proc_ppid(&std::fs::read_to_string(dir.join("stat")).ok()?)
}

/// Field 4 of `stat`, counted from the last closing paren: `comm` is unquoted
/// and can hold spaces and parens of its own.
pub(crate) fn parse_proc_ppid(stat: &str) -> Option<u32> {
    stat.get(stat.rfind(')')? + 1..)?
        .split_whitespace()
        .nth(1)?
        .parse()
        .ok()
}

#[cfg(test)]
mod reap_logic_tests {
    use super::*;

    fn row(pid: u32, ppid: u32, args: &str, parent: Option<u32>) -> ProcessSnapshot {
        ProcessSnapshot {
            pid,
            ppid,
            args: args.into(),
            harness_parent: parent,
        }
    }

    #[test]
    fn signal_pid_rejects_values_that_would_signal_everything() {
        assert_eq!(signal_pid(0), None);
        assert_eq!(signal_pid(u32::MAX), None);
        assert_eq!(signal_pid(i32::MAX as u32 + 1), None);
        assert_eq!(signal_pid(1), Some(1));
        assert_eq!(signal_pid(42), Some(42));
    }

    #[test]
    fn parse_proc_ppid_skips_a_comm_holding_spaces_and_parens() {
        assert_eq!(
            parse_proc_ppid("2436 (opencode) S 1 2436 2436 0 -1"),
            Some(1)
        );
        assert_eq!(
            parse_proc_ppid("2436 (Web Content (x)) S 21504 2436 0 -1"),
            Some(21504)
        );
        assert_eq!(parse_proc_ppid("2436 no-parens S 1"), None);
    }

    #[test]
    fn harness_parent_from_bytes_reads_the_marker() {
        let mut buf = b"PATH=/usr/bin\0".to_vec();
        buf.extend_from_slice(HARNESS_PARENT_ENV.as_bytes());
        buf.extend_from_slice(b"=21504\0HOME=/tmp\0");
        assert_eq!(harness_parent_from_bytes(&buf), Some(21504));
    }

    #[test]
    fn should_reap_marked_child_of_a_dead_parent() {
        let proc = row(
            10,
            1,
            "/Users/n/.local/bin/opencode --use-system-ca index.js acp",
            Some(999),
        );
        assert!(should_reap_process(&proc, 42, |_| false));
        assert!(!should_reap_process(&proc, 42, |_| true));
    }

    #[test]
    fn should_not_reap_our_own_marked_child() {
        let proc = row(10, 42, "/Users/n/.local/bin/opencode acp", Some(42));
        assert!(!should_reap_process(&proc, 42, |_| true));
    }

    #[test]
    fn should_not_reap_a_terminal_program_even_if_marked() {
        assert!(!should_reap_process(
            &row(10, 1, "tmux new -s work", Some(999)),
            42,
            |_| false,
        ));
        assert!(!should_reap_process(
            &row(11, 1, "npm start", Some(999)),
            42,
            |_| false,
        ));
        assert!(!should_reap_process(
            &row(12, 1, "-zsh", Some(999)),
            42,
            |_| false,
        ));
    }

    #[test]
    fn looks_like_harness_argv_accepts_agent_clis_only() {
        assert!(looks_like_harness_argv(
            "/Users/n/.local/bin/opencode --help"
        ));
        assert!(looks_like_harness_argv(
            "/opt/homebrew/bin/node opencode serve"
        ));
        assert!(!looks_like_harness_argv("tmux new -s work"));
        assert!(!looks_like_harness_argv("npm start"));
        assert!(!looks_like_harness_argv(
            "node /Users/n/code/app/node_modules/typescript/lib/tsserver.js"
        ));
    }

    #[test]
    fn parse_ps_pid_command_does_not_treat_the_binary_as_ppid() {
        let (pid, command) = parse_ps_pid_command(
            " 27129 /Users/n/opencode serve PATH=/usr/bin KERNELCODE_HARNESS_PARENT=21504 HOME=/tmp",
        )
        .unwrap();
        assert_eq!(pid, 27129);
        assert_eq!(harness_parent_from_bytes(command.as_bytes()), Some(21504));
    }
}
