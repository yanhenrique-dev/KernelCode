use crate::error::AppResult;
use crate::harness::HarnessHost;
use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::sync::{Mutex, OnceLock};
use tauri::State;

#[derive(Clone)]
pub(crate) struct ProcessRoot {
    pub session_id: String,
    pub pid: u32,
    pub identity: Option<String>,
    pub cwd: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ResourceUsage {
    cpu_percent: Option<f64>,
    memory_pressure: Option<u32>,
    memory_total: Option<u64>,
    memory_available: Option<u64>,
}

/// One app's share, with same-named processes added together. WebKit and
/// browsers spread a single app across many pids, so an ungrouped list reads
/// as noise instead of an answer.
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ResourceConsumer {
    pid: u32,
    name: String,
    processes: u32,
    cpu_percent: f64,
    memory_bytes: u64,
    own: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ResourceConsumers {
    memory: Vec<ResourceConsumer>,
    cpu: Vec<ResourceConsumer>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OwnedProcess {
    pid: u32,
    identity: String,
    session_id: String,
    cwd: String,
    command: String,
    cpu_percent: f64,
    memory_bytes: u64,
    agent: bool,
}

#[derive(Clone)]
struct Process {
    pid: u32,
    parent: u32,
    name: String,
    command: String,
    cpu: f64,
    memory: u64,
    /// Kernel threads have no cmdline; they add noise to a consumer list.
    kernel: bool,
}

/// Kernel process birth time prevents PID reuse from authorizing a stop.
pub(crate) fn identity(pid: u32) -> Option<String> {
    let stat = std::fs::read_to_string(format!("/proc/{pid}/stat")).ok()?;
    Some(format!("{pid}:{}", parse_stat(&stat)?.starttime))
}

#[tauri::command]
pub fn resource_usage() -> ResourceUsage {
    let memory = linux_memory_bytes();
    ResourceUsage {
        cpu_percent: linux_cpu_percent(),
        memory_pressure: linux_memory_pressure(),
        memory_total: memory.map(|(total, _)| total),
        memory_available: memory.map(|(_, available)| available),
    }
}

/// CPU busy share between the last two calls, from /proc/stat deltas.
fn linux_cpu_percent() -> Option<f64> {
    static PREVIOUS: Mutex<Option<(u64, u64)>> = Mutex::new(None);
    let (total, idle) = cpu_ticks()?;
    let mut previous = PREVIOUS.lock().unwrap_or_else(|error| error.into_inner());
    let percent = previous
        .filter(|(before_total, _)| total > *before_total)
        .map(|(before_total, before_idle)| {
            let total_delta = total - before_total;
            let idle_delta = idle.saturating_sub(before_idle).min(total_delta);
            100.0 * (total_delta - idle_delta) as f64 / total_delta as f64
        });
    *previous = Some((total, idle));
    percent
}

/// (total ticks, idle + iowait ticks) across all cores.
fn cpu_ticks() -> Option<(u64, u64)> {
    let line = std::fs::read_to_string("/proc/stat").ok()?;
    let fields: Vec<u64> = line
        .lines()
        .next()?
        .split_whitespace()
        .skip(1)
        .filter_map(|value| value.parse().ok())
        .collect();
    Some((
        fields.iter().sum(),
        fields.get(3).unwrap_or(&0) + fields.get(4).unwrap_or(&0),
    ))
}

/// Pressure domain: 1 normal, 2 warning, 4 critical.
fn linux_memory_pressure() -> Option<u32> {
    if let Ok(psi) = std::fs::read_to_string("/proc/pressure/memory") {
        if let Some(level) = psi_level(&psi) {
            return Some(level);
        }
    }
    let meminfo = std::fs::read_to_string("/proc/meminfo").ok()?;
    meminfo_level(&meminfo)
}

/// PSI "some" avg10: under 5% stalled work is normal, 20%+ is critical.
fn psi_level(psi: &str) -> Option<u32> {
    let line = psi.lines().find(|line| line.starts_with("some "))?;
    let avg10: f64 = line.split_whitespace().find_map(|token| {
        token
            .strip_prefix("avg10=")
            .and_then(|value| value.parse().ok())
    })?;
    Some(if avg10 < 5.0 {
        1
    } else if avg10 < 20.0 {
        2
    } else {
        4
    })
}

/// Total and available memory in bytes, from /proc/meminfo.
fn linux_memory_bytes() -> Option<(u64, u64)> {
    let meminfo = std::fs::read_to_string("/proc/meminfo").ok()?;
    meminfo_bytes(&meminfo)
}

fn meminfo_bytes(meminfo: &str) -> Option<(u64, u64)> {
    let value = |key: &str| {
        meminfo.lines().find_map(|line| {
            line.strip_prefix(key)
                .and_then(|rest| rest.split_whitespace().next()?.parse::<u64>().ok())
        })
    };
    let total = value("MemTotal:")?.saturating_mul(1024);
    // MemAvailable is the modern measure; MemFree keeps old kernels usable.
    let available = value("MemAvailable:")
        .or_else(|| value("MemFree:"))?
        .saturating_mul(1024);
    Some((total, available.min(total)))
}

/// Without PSI (kernel < 4.20) fall back to free-memory share.
fn meminfo_level(meminfo: &str) -> Option<u32> {
    let (total, available) = meminfo_bytes(meminfo)?;
    let ratio = available as f64 / total.max(1) as f64;
    Some(if ratio >= 0.20 {
        1
    } else if ratio >= 0.05 {
        2
    } else {
        4
    })
}

/// A /proc walk beats spawning ps: no child process, no PATH dependence,
/// and the parse is the same one identity() and live_descendant() trust.
fn process_snapshot() -> AppResult<HashMap<u32, Process>> {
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

fn owner<'a>(
    pid: u32,
    processes: &HashMap<u32, Process>,
    roots: &'a [ProcessRoot],
) -> Option<&'a ProcessRoot> {
    let mut seen = HashSet::new();
    let mut current = pid;
    while current > 1 && seen.insert(current) {
        if let Some(root) = roots
            .iter()
            .find(|root| root.pid == current && root.identity.is_some())
        {
            return Some(root);
        }
        current = processes.get(&current)?.parent;
    }
    None
}

fn verified_roots(host: &HarnessHost) -> Vec<ProcessRoot> {
    host.process_roots()
        .into_iter()
        .filter(|root| root.identity.is_some() && identity(root.pid) == root.identity)
        .collect()
}

#[tauri::command]
pub async fn resource_processes(host: State<'_, HarnessHost>) -> AppResult<Vec<OwnedProcess>> {
    let roots = verified_roots(&host);
    if roots.is_empty() {
        return Ok(Vec::new());
    }
    crate::background_work::read(move || {
        let processes = process_snapshot()?;
        let mut owned: Vec<OwnedProcess> = processes
            .values()
            .filter_map(|process| {
                let root = owner(process.pid, &processes, &roots)?;
                Some(OwnedProcess {
                    pid: process.pid,
                    identity: identity(process.pid)?,
                    session_id: root.session_id.clone(),
                    cwd: root.cwd.clone(),
                    command: process.command.clone(),
                    cpu_percent: process.cpu,
                    memory_bytes: process.memory,
                    agent: process.pid == root.pid,
                })
            })
            .collect();
        owned.sort_by(|a, b| {
            b.cpu_percent
                .total_cmp(&a.cpu_percent)
                .then(b.memory_bytes.cmp(&a.memory_bytes))
        });
        Ok(owned)
    })
    .await?
}

#[tauri::command]
pub async fn resource_consumers() -> AppResult<ResourceConsumers> {
    crate::background_work::read(|| {
        let processes = process_snapshot()?;
        Ok(consumers_from(&processes, std::process::id(), 8))
    })
    .await?
}

fn own_process(pid: u32, processes: &HashMap<u32, Process>, own_pid: u32) -> bool {
    let mut current = pid;
    let mut seen = HashSet::new();
    while current > 1 && seen.insert(current) {
        if current == own_pid {
            return true;
        }
        let Some(process) = processes.get(&current) else {
            return false;
        };
        current = process.parent;
    }
    false
}

#[derive(Default)]
struct ConsumerGroup {
    pid: u32,
    name: String,
    processes: u32,
    cpu_percent: f64,
    memory_bytes: u64,
    own: bool,
}

fn consumers_from(
    processes: &HashMap<u32, Process>,
    own_pid: u32,
    limit: usize,
) -> ResourceConsumers {
    let mut groups: HashMap<&str, ConsumerGroup> = HashMap::new();
    for process in processes.values() {
        if process.kernel {
            continue;
        }
        let group = groups.entry(process.name.as_str()).or_default();
        if group.processes == 0 {
            group.pid = process.pid;
            group.name = process.name.clone();
        }
        group.processes += 1;
        group.cpu_percent += process.cpu;
        group.memory_bytes = group.memory_bytes.saturating_add(process.memory);
        group.own |= own_process(process.pid, processes, own_pid);
    }
    let rows: Vec<ResourceConsumer> = groups
        .into_values()
        .map(|group| ResourceConsumer {
            pid: group.pid,
            name: group.name,
            processes: group.processes,
            cpu_percent: group.cpu_percent,
            memory_bytes: group.memory_bytes,
            own: group.own,
        })
        .collect();
    let mut memory = rows.clone();
    memory.retain(|row| row.memory_bytes > 0);
    memory.sort_by(|a, b| {
        b.memory_bytes
            .cmp(&a.memory_bytes)
            .then(b.cpu_percent.total_cmp(&a.cpu_percent))
    });
    memory.truncate(limit);
    let mut cpu = rows;
    cpu.retain(|row| row.cpu_percent >= 0.5);
    cpu.sort_by(|a, b| {
        b.cpu_percent
            .total_cmp(&a.cpu_percent)
            .then(b.memory_bytes.cmp(&a.memory_bytes))
    });
    cpu.truncate(limit);
    ResourceConsumers { memory, cpu }
}

fn validate_tool<'a>(
    pid: u32,
    stamp: &str,
    processes: &HashMap<u32, Process>,
    roots: &'a [ProcessRoot],
) -> AppResult<&'a ProcessRoot> {
    let root =
        owner(pid, processes, roots).ok_or("This process is no longer owned by KernelCode")?;
    if identity(root.pid) != root.identity {
        return Err("The owning agent has exited or changed".into());
    }
    if root.pid == pid {
        return Err("Use Stop agent for the agent process".into());
    }
    if identity(pid).as_deref() != Some(stamp) {
        return Err("This process has exited or changed; refresh the list".into());
    }
    if !live_descendant(pid, root.pid, root.identity.as_deref().unwrap_or_default()) {
        return Err("This process is no longer owned by KernelCode".into());
    }
    Ok(root)
}

/// Fields from /proc/<pid>/stat needed for ownership checks and snapshots.
/// The comm field (2) can hold spaces and parentheses, so parsing starts
/// after the LAST ')' and the remaining fields are read from there.
struct StatFields<'a> {
    comm: &'a str,
    ppid: u32,
    utime: u64,
    stime: u64,
    starttime: u64,
    rss_pages: u64,
}

fn parse_stat(stat: &str) -> Option<StatFields<'_>> {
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

fn live_descendant(pid: u32, ancestor: u32, stamp: &str) -> bool {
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

/// Called only by the user's Stop build/tool action. Never by pressure detection.
#[tauri::command]
pub async fn resource_stop_tool(
    host: State<'_, HarnessHost>,
    pid: u32,
    identity: String,
) -> AppResult<()> {
    let roots = verified_roots(&host);
    // A user's stop request must not queue behind optional Git/index reads.
    tauri::async_runtime::spawn_blocking(move || stop_tool(pid, &identity, &roots))
        .await
        .map_err(|error| error.to_string())?
}

fn stop_tool(pid: u32, stamp: &str, roots: &[ProcessRoot]) -> AppResult<()> {
    let processes = process_snapshot()?;
    let root = validate_tool(pid, stamp, &processes, roots)?;
    let mut subtree = HashSet::from([pid]);
    loop {
        let before = subtree.len();
        for process in processes.values() {
            if subtree.contains(&process.parent)
                && owner(process.pid, &processes, roots).is_some_and(|entry| entry.pid == root.pid)
                && process.pid != root.pid
            {
                subtree.insert(process.pid);
            }
        }
        if before == subtree.len() {
            break;
        }
    }
    let targets: Vec<_> = subtree
        .into_iter()
        .filter_map(|candidate| {
            let birth = identity(candidate)?;
            if !live_descendant(candidate, pid, stamp)
                || identity(candidate).as_ref() != Some(&birth)
            {
                return None;
            }
            Some((candidate, birth))
        })
        .collect();
    #[cfg(unix)]
    for (pid, stamp) in &targets {
        if identity(*pid).as_ref() == Some(stamp) {
            // A u32 that does not fit a pid_t must never wrap into a negative
            // value: kill(-n, ..) would signal a process group instead.
            if let Ok(target) = i32::try_from(*pid) {
                // SAFETY: Arguments are valid for this platform call and no caller memory is retained after return.
                unsafe {
                    libc::kill(target, libc::SIGTERM);
                }
            }
        }
    }
    // Escalation belongs to this explicit stop request; recheck birth times.
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_secs(2));
        for (pid, stamp) in targets {
            if identity(pid).as_ref() == Some(&stamp) {
                if let Ok(target) = i32::try_from(pid) {
                    // SAFETY: Arguments are valid for this platform call and no caller memory is retained after return.
                    unsafe {
                        libc::kill(target, libc::SIGKILL);
                    }
                }
            }
        }
    });
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn ancestry_never_includes_unrelated_or_ancestor_processes() {
        let rows = [
            Process {
                pid: 10,
                parent: 1,
                name: "agent".into(),
                command: "agent".into(),
                cpu: 0.0,
                memory: 102_400,
                kernel: false,
            },
            Process {
                pid: 11,
                parent: 10,
                name: "cargo".into(),
                command: "cargo build".into(),
                cpu: 120.0,
                memory: 2_097_152,
                kernel: false,
            },
            Process {
                pid: 12,
                parent: 11,
                name: "rustc".into(),
                command: "rustc module.rs".into(),
                cpu: 100.0,
                memory: 4_194_304,
                kernel: false,
            },
            Process {
                pid: 20,
                parent: 1,
                name: "unrelated".into(),
                command: "unrelated".into(),
                cpu: 10.0,
                memory: 102_400,
                kernel: false,
            },
        ];
        let processes = rows.into_iter().map(|row| (row.pid, row)).collect();
        let roots = [ProcessRoot {
            session_id: "owned".into(),
            pid: 10,
            identity: Some("10:1:1".into()),
            cwd: "/worktree".into(),
        }];
        assert_eq!(owner(12, &processes, &roots).unwrap().session_id, "owned");
        assert!(owner(20, &processes, &roots).is_none());
        assert!(owner(1, &processes, &roots).is_none());
        assert!(validate_tool(10, "10:1:1", &processes, &roots).is_err());
        assert!(validate_tool(12, "stale", &processes, &roots).is_err());
    }

    #[test]
    fn parse_stat_survives_spaces_and_parens_in_comm() {
        // comm is "weird (name) here"; parsing starts after the LAST ')'.
        let stat = " 1234 (weird (name) here) S 1233 1233 1233 0 -1 4194304 0 0 0 0 5 6 0 0 20 0 1 0 7890123 100000 100 18446744073709551615";
        let fields = parse_stat(stat).unwrap();
        assert_eq!(fields.comm, "weird (name) here");
        assert_eq!(fields.ppid, 1233);
        assert_eq!(fields.utime, 5);
        assert_eq!(fields.stime, 6);
        assert_eq!(fields.starttime, 7890123);
        assert_eq!(fields.rss_pages, 100);
    }

    #[test]
    fn psi_levels_map_avg10_to_the_pressure_domain() {
        let psi = |avg10: &str| {
            format!(
                "some avg10={avg10} avg60=0.29 avg300=0.50 total=1\nfull avg10=0.00 avg60=0.22 avg300=0.39 total=1"
            )
        };
        assert_eq!(psi_level(&psi("0.00")), Some(1));
        assert_eq!(psi_level(&psi("4.99")), Some(1));
        assert_eq!(psi_level(&psi("5.00")), Some(2));
        assert_eq!(psi_level(&psi("19.99")), Some(2));
        assert_eq!(psi_level(&psi("20.00")), Some(4));
        // A "full"-only file has no "some" line to trust.
        assert_eq!(
            psi_level("full avg10=90.00 avg60=0.00 avg300=0.00 total=1"),
            None
        );
    }

    #[test]
    fn meminfo_levels_fall_back_when_psi_is_missing() {
        let meminfo = |available: &str| {
            format!("MemTotal: 16384256 kB\nMemFree: 100 kB\nMemAvailable: {available} kB\n")
        };
        assert_eq!(meminfo_level(&meminfo("4000000")), Some(1)); // 24% free
        assert_eq!(meminfo_level(&meminfo("1000000")), Some(2)); // 6% free
        assert_eq!(meminfo_level(&meminfo("100")), Some(4)); // nearly full
        assert_eq!(meminfo_level("MemFree: 100 kB\n"), None);
    }

    #[test]
    fn meminfo_reports_bytes_for_the_usage_bar() {
        let meminfo = "MemTotal: 16384256 kB\nMemAvailable: 4194304 kB\n";
        assert_eq!(
            meminfo_bytes(meminfo),
            Some((16384256 * 1024, 4194304 * 1024))
        );
        // MemAvailable predates most supported kernels; MemFree still yields
        // a conservative bar instead of hiding it.
        assert_eq!(
            meminfo_bytes("MemTotal: 1024 kB\nMemFree: 512 kB\n"),
            Some((1024 * 1024, 512 * 1024))
        );
        assert_eq!(meminfo_bytes("MemTotal: 1024 kB\n"), None);
        assert_eq!(meminfo_bytes("MemFree: 1 kB\n"), None);
    }

    fn process(pid: u32, parent: u32, name: &str, cpu: f64, memory: u64) -> Process {
        Process {
            pid,
            parent,
            name: name.into(),
            command: name.into(),
            cpu,
            memory,
            kernel: false,
        }
    }

    #[test]
    fn consumers_group_the_same_app_and_mark_kernelcode() {
        let gb = 1024 * 1024 * 1024;
        let rows = [
            process(100, 1, "kernelcode", 5.0, gb),
            process(101, 100, "WebKitWebProcess", 10.0, gb / 2),
            process(102, 1, "firefox", 15.0, gb * 2),
            process(103, 1, "firefox", 5.0, gb),
            Process {
                kernel: true,
                ..process(104, 1, "kworker", 50.0, 0)
            },
        ];
        let processes = rows.into_iter().map(|row| (row.pid, row)).collect();
        let consumers = consumers_from(&processes, 100, 3);

        assert_eq!(consumers.memory[0].name, "firefox");
        assert_eq!(consumers.memory[0].processes, 2);
        assert_eq!(consumers.memory[0].memory_bytes, gb * 3);
        assert!(!consumers.memory[0].own);
        assert_eq!(consumers.memory[1].name, "kernelcode");
        assert!(consumers.memory[1].own);
        assert_eq!(consumers.memory[2].name, "WebKitWebProcess");
        assert!(consumers.memory[2].own);
        // Kernel threads stay out of both lists.
        assert_eq!(consumers.cpu[0].name, "firefox");
        assert_eq!(consumers.cpu[0].cpu_percent, 20.0);
        assert_eq!(consumers.cpu[1].name, "WebKitWebProcess");
        assert!(consumers.cpu.iter().all(|row| row.name != "kworker"));
    }

    #[test]
    fn stopping_a_tool_preserves_its_agent_and_sibling() {
        use std::process::Command;
        struct Child(std::process::Child);
        impl Drop for Child {
            fn drop(&mut self) {
                let _ = self.0.kill();
                let _ = self.0.wait();
            }
        }
        let root_pid = std::process::id();
        let root = ProcessRoot {
            session_id: "test".into(),
            pid: root_pid,
            identity: identity(root_pid),
            cwd: "/tmp".into(),
        };
        let mut tool = Child(Command::new("sleep").arg("30").spawn().unwrap());
        let mut sibling = Child(Command::new("sleep").arg("30").spawn().unwrap());
        let pid = tool.0.id();
        let stamp = identity(pid).unwrap();
        assert!(stop_tool(pid, "stale identity", std::slice::from_ref(&root)).is_err());
        assert!(tool.0.try_wait().unwrap().is_none());
        stop_tool(pid, &stamp, std::slice::from_ref(&root)).unwrap();
        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(3);
        while tool.0.try_wait().unwrap().is_none() && std::time::Instant::now() < deadline {
            std::thread::sleep(std::time::Duration::from_millis(10));
        }
        assert!(tool.0.try_wait().unwrap().is_some());
        assert!(sibling.0.try_wait().unwrap().is_none());
        assert_eq!(identity(root_pid), root.identity);
    }
}
