//! Checkpoint store lifecycle: session directories, manifests, apply,
//! cleanup and the startup pass that forgets removed sessions.
//!
//! This file is only the facade and the shared store state. `capture` owns the
//! session baseline, tool-boundary snapshots and review status, `apply` the
//! integration, undo and forget operations, and `diff` the per-file diffs and
//! test-only aggregate stats.

mod apply;
mod capture;
mod diff;

use std::collections::HashSet;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};

use tauri::{AppHandle, Manager};

use crate::error::AppResult;

use super::model::Manifest;
use super::state::read_manifest;
use super::util::same_cwd;

#[derive(Clone)]
pub struct CheckpointStore {
    pub(super) root: PathBuf,
    pub(super) gate: Arc<Mutex<()>>,
}

impl CheckpointStore {
    pub(super) fn new(root: PathBuf) -> Self {
        Self {
            root,
            gate: Arc::new(Mutex::new(())),
        }
    }

    pub(super) fn exclusive<T>(
        &self,
        operation: impl FnOnce(&Self) -> AppResult<T>,
    ) -> AppResult<T> {
        let _guard = self
            .gate
            .lock()
            .map_err(|_| "Checkpoint store lock poisoned".to_string())?;
        operation(self)
    }

    pub(super) fn session_dir(&self, session_id: &str) -> PathBuf {
        self.root.join(session_id)
    }

    pub(super) fn load_matching(&self, session_id: &str, cwd: &str) -> AppResult<Option<Manifest>> {
        let dir = self.session_dir(session_id);
        let Some(manifest) = read_manifest(&dir)? else {
            return Ok(None);
        };
        if !same_cwd(&manifest.cwd, cwd) {
            return Ok(None);
        }
        Ok(Some(manifest))
    }

    /// Paths already claimed by another live session in the same project.
    pub(super) fn foreign_touched_paths(
        &self,
        cwd: &str,
        except_session_id: &str,
    ) -> HashSet<String> {
        let mut paths = HashSet::new();
        let entries = match std::fs::read_dir(&self.root) {
            Ok(entries) => entries,
            Err(_) => return paths,
        };
        for entry in entries.flatten() {
            let session_id = entry.file_name().to_string_lossy().into_owned();
            if session_id == except_session_id {
                continue;
            }
            let dir = entry.path();
            let Ok(Some(manifest)) = read_manifest(&dir) else {
                continue;
            };
            if !same_cwd(&manifest.cwd, cwd) {
                continue;
            }
            paths.extend(manifest.touched.intersection(&manifest.prepared).cloned());
        }
        paths
    }
}

pub fn init(app: &AppHandle) -> AppResult<()> {
    let dir = crate::app_paths::data_dir(app)?.join("checkpoints");
    crate::app_paths::ensure_private_dir(&dir, true)?;
    let store = CheckpointStore::new(dir);
    app.manage(store.clone());
    // Delete snapshots left by sessions removed before session_delete learned
    // to forget checkpoints. Runs off the startup path; a missing row is not
    // an error and a session created later is never in the old directory.
    let Some(sessions) = app.try_state::<crate::session_store::SessionStore>() else {
        return Ok(());
    };
    let Ok(conn) = sessions.lock_conn() else {
        return Ok(());
    };
    let mut ids = std::collections::HashSet::new();
    if let Ok(mut statement) = conn.prepare("SELECT id FROM sessions") {
        if let Ok(rows) = statement.query_map([], |row| row.get::<_, String>(0)) {
            ids.extend(rows.flatten());
        }
    }
    drop(conn);
    let root = store.root.clone();
    std::thread::spawn(move || {
        let Ok(entries) = std::fs::read_dir(&root) else {
            return;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            if !path.is_dir() {
                continue;
            }
            let Some(id) = path.file_name().and_then(|name| name.to_str()) else {
                continue;
            };
            if !ids.contains(id) {
                let _ = store.forget_session(id);
            }
        }
    });
    Ok(())
}
