//! Ancestry and grouping rules shared by the resource commands.
//!
//! A process belongs to a root only when every step of the parent chain is
//! present in the snapshot; grouping then folds same-named processes into one
//! row so a multi-process app reads as a single consumer.

use std::collections::{HashMap, HashSet};

use crate::error::AppResult;
use crate::harness::HarnessHost;

use super::model::{ConsumerGroup, Process, ProcessRoot, ResourceConsumer, ResourceConsumers};
use super::procfs::{identity, live_descendant};

pub(super) fn owner<'a>(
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

pub(super) fn verified_roots(host: &HarnessHost) -> Vec<ProcessRoot> {
    host.process_roots()
        .into_iter()
        .filter(|root| root.identity.is_some() && identity(root.pid) == root.identity)
        .collect()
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

pub(super) fn consumers_from(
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

pub(super) fn validate_tool<'a>(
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
