//! Control state: grants, pending replies, active turns and the host handle.
//!
//! `Inner` is only reached through `ControlHost`'s mutex; every field and
//! helper stays crate-internal.

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{mpsc, Arc, Mutex};

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use super::credentials::remove_control_credential;
use super::scratch::remove_worker_scratch;

#[derive(Clone)]
pub(super) struct Grant {
    pub(super) window: String,
    pub(super) session: String,
    pub(super) cwd: String,
    pub(super) token: String,
}
pub(super) struct Pending {
    pub(super) window: String,
    pub(super) reply: mpsc::Sender<Value>,
}
pub(super) struct ActiveTurn {
    pub(super) window: String,
    pub(super) cwd: String,
    pub(super) app_allowed: bool,
}
#[derive(Default)]
pub(super) struct Inner {
    pub(super) grants: HashMap<String, Grant>,
    pub(super) app_grants: HashMap<String, Grant>,
    pub(super) notes_grants: HashMap<String, Grant>,
    pub(super) pending: HashMap<String, Pending>,
    pub(super) workers: HashMap<String, String>,
    pub(super) scratch: HashMap<String, PathBuf>,
    pub(super) active: HashMap<String, ActiveTurn>,
}
impl Inner {
    // Provider processes can stay alive between turns, so install the token
    // before their first spawn. request_grant still requires an opted-in turn.
    pub(super) fn prepare_app_grant(&mut self, session: &str, window: &str, cwd: &str) -> bool {
        if self.workers.contains_key(session) || self.grants.contains_key(session) {
            return false;
        }
        let token = self
            .app_grants
            .get(session)
            .map(|grant| grant.token.clone())
            .unwrap_or_else(|| {
                format!(
                    "{}{}",
                    uuid::Uuid::new_v4().simple(),
                    uuid::Uuid::new_v4().simple()
                )
            });
        self.app_grants.insert(
            session.to_string(),
            Grant {
                window: window.to_string(),
                session: session.to_string(),
                cwd: cwd.to_string(),
                token,
            },
        );
        true
    }

    /// One token per session, rotated only when the user turns access on
    /// again. The setting owns the lifetime of this grant.
    pub(super) fn prepare_notes_grant(&mut self, session: &str, window: &str, cwd: &str) -> String {
        if let Some(grant) = self
            .notes_grants
            .get(session)
            .filter(|grant| grant.window == window && grant.cwd == cwd)
        {
            return grant.token.clone();
        }
        let token = format!(
            "{}{}",
            uuid::Uuid::new_v4().simple(),
            uuid::Uuid::new_v4().simple()
        );
        self.notes_grants.insert(
            session.to_string(),
            Grant {
                window: window.to_string(),
                session: session.to_string(),
                cwd: cwd.to_string(),
                token: token.clone(),
            },
        );
        token
    }

    pub(super) fn window_sessions(&self, label: &str) -> Vec<String> {
        let leads: Vec<String> = self
            .grants
            .values()
            .filter(|grant| grant.window == label)
            .map(|grant| grant.session.clone())
            .collect();
        let mut ids = leads.clone();
        ids.extend(
            self.app_grants
                .values()
                .filter(|grant| grant.window == label)
                .map(|grant| grant.session.clone()),
        );
        ids.extend(
            self.notes_grants
                .values()
                .filter(|grant| grant.window == label)
                .map(|grant| grant.session.clone()),
        );
        ids.extend(
            self.workers
                .iter()
                .filter(|(_, lead)| leads.contains(lead))
                .map(|(id, _)| id.clone()),
        );
        ids.extend(
            self.active
                .iter()
                .filter(|(_, turn)| turn.window == label)
                .map(|(id, _)| id.clone()),
        );
        ids.sort();
        ids.dedup();
        ids
    }
    pub(super) fn close_window(&mut self, label: &str) -> Vec<String> {
        let ids = self.window_sessions(label);
        let removed_cwds: Vec<String> = self
            .grants
            .values()
            .filter(|grant| ids.contains(&grant.session))
            .map(|grant| grant.cwd.clone())
            .collect();
        self.grants.retain(|id, _| !ids.contains(id));
        self.app_grants.retain(|id, _| !ids.contains(id));
        self.notes_grants.retain(|id, _| !ids.contains(id));
        self.workers.retain(|id, _| !ids.contains(id));
        let scratch: Vec<PathBuf> = self
            .scratch
            .iter()
            .filter(|(id, _)| ids.contains(*id))
            .map(|(_, path)| path.clone())
            .collect();
        self.scratch.retain(|id, _| !ids.contains(id));
        for path in scratch {
            remove_worker_scratch(&path);
        }
        self.active.retain(|id, _| !ids.contains(id));
        self.pending.retain(|_, pending| {
            if pending.window != label {
                return true;
            }
            let _ = pending
                .reply
                .send(json!({"ok":false,"error":"KernelCode window closed"}));
            false
        });
        for cwd in &removed_cwds {
            remove_control_credential(cwd);
        }
        ids
    }
}
pub struct ControlHost {
    pub(super) endpoint: String,
    pub(super) inner: Arc<Mutex<Inner>>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct Request {
    pub(super) token: String,
    pub(super) namespace: String,
    pub(super) action: String,
    pub(super) input: Value,
    pub(super) request_id: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct Event {
    pub(super) id: String,
    pub(super) namespace: String,
    pub(super) session_id: String,
    pub(super) request_id: String,
    pub(super) action: String,
    pub(super) input: Value,
}

/// Credentials for the notes-only CLI. The frontend injects these into an
/// agent only while its "allow agents to read notes" setting is on.
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NotesAccess {
    pub endpoint: String,
    pub token: String,
    pub executable: String,
}
