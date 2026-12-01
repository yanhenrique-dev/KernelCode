//! The four resource Tauri entry points and the explicit stop path.
//!
//! Each command keeps its original body and error wording; snapshots,
//! ownership checks and metrics live in the sibling modules.

use std::collections::HashSet;

use tauri::State;

use crate::error::AppResult;
use crate::harness::HarnessHost;

use super::metrics::{linux_cpu_percent, linux_memory_bytes, linux_memory_pressure};
use super::model::{OwnedProcess, ProcessRoot, ResourceConsumers, ResourceUsage};
use super::ownership::{consumers_from, owner, validate_tool, verified_roots};
use super::procfs::{identity, live_descendant, process_snapshot};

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

pub(crate) fn stop_tool(pid: u32, stamp: &str, roots: &[ProcessRoot]) -> AppResult<()> {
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
