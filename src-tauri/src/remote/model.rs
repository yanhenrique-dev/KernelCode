//! Remote connection state and the machine metadata exposed to the renderer.
//!
//! `RemoteConnections` owns the credential-store lock, the SSH tunnel leases and
//! the in-flight setup jobs. `StoredMachine` is the on-disk record; `Machine` is
//! its renderer-facing projection and deliberately omits the bearer token.

use std::collections::HashMap;
use std::sync::{Arc, Mutex};

use serde::{Deserialize, Serialize};

use crate::error::AppResult;
use crate::remote_ssh::{Job, SshTarget, Tunnels};

#[derive(Default)]
pub struct RemoteConnections {
    pub(super) store: Mutex<()>,
    pub(super) tunnels: Tunnels,
    pub(super) jobs: Mutex<HashMap<String, Arc<Job>>>,
}

impl RemoteConnections {
    pub fn shutdown(&self) {
        if let Ok(jobs) = self.jobs.lock() {
            for job in jobs.values() {
                job.cancel();
            }
        }
        self.tunnels.clear();
    }
    pub(super) fn job(&self, id: &str) -> AppResult<Arc<Job>> {
        self.jobs
            .lock()
            .map_err(|_| "Connection setup is unavailable")?
            .get(id)
            .cloned()
            .ok_or_else(|| "Connection setup has expired".into())
    }
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct StoredMachine {
    pub(super) id: String,
    pub(super) name: String,
    pub(super) endpoint: String,
    pub(super) environment_id: String,
    pub(super) token: String,
    #[serde(default)]
    pub(super) ssh: Option<SshTarget>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Machine {
    id: String,
    name: String,
    endpoint: String,
    environment_id: String,
    ssh: Option<SshTarget>,
}

impl StoredMachine {
    pub(super) fn public(&self) -> Machine {
        Machine {
            id: self.id.clone(),
            name: self.name.clone(),
            endpoint: self.endpoint.clone(),
            environment_id: self.environment_id.clone(),
            ssh: self.ssh.clone(),
        }
    }
}
