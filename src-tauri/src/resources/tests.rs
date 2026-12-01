//! Behavior pins for the resources module.

use super::metrics::{meminfo_bytes, meminfo_level, psi_level};
use super::model::Process;
use super::ownership::{consumers_from, owner, validate_tool};
use super::procfs::parse_stat;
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
