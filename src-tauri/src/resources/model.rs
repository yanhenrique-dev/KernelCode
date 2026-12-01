//! Wire types and internal process rows for the resources module.
//!
//! The derives and `camelCase` renames are the IPC contract; field names must
//! keep matching the frontend resource model. Field visibility stays inside
//! the `resources` subtree so sibling modules can build and read these values.

use serde::Serialize;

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
    pub(super) cpu_percent: Option<f64>,
    pub(super) memory_pressure: Option<u32>,
    pub(super) memory_total: Option<u64>,
    pub(super) memory_available: Option<u64>,
}

/// One app's share, with same-named processes added together. WebKit and
/// browsers spread a single app across many pids, so an ungrouped list reads
/// as noise instead of an answer.
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ResourceConsumer {
    pub(super) pid: u32,
    pub(super) name: String,
    pub(super) processes: u32,
    pub(super) cpu_percent: f64,
    pub(super) memory_bytes: u64,
    pub(super) own: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ResourceConsumers {
    pub(super) memory: Vec<ResourceConsumer>,
    pub(super) cpu: Vec<ResourceConsumer>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OwnedProcess {
    pub(super) pid: u32,
    pub(super) identity: String,
    pub(super) session_id: String,
    pub(super) cwd: String,
    pub(super) command: String,
    pub(super) cpu_percent: f64,
    pub(super) memory_bytes: u64,
    pub(super) agent: bool,
}

#[derive(Clone)]
pub(super) struct Process {
    pub(super) pid: u32,
    pub(super) parent: u32,
    pub(super) name: String,
    pub(super) command: String,
    pub(super) cpu: f64,
    pub(super) memory: u64,
    /// Kernel threads have no cmdline; they add noise to a consumer list.
    pub(super) kernel: bool,
}

#[derive(Default)]
pub(super) struct ConsumerGroup {
    pub(super) pid: u32,
    pub(super) name: String,
    pub(super) processes: u32,
    pub(super) cpu_percent: f64,
    pub(super) memory_bytes: u64,
    pub(super) own: bool,
}
