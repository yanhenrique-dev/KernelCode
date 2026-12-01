//! Integrating worker deltas and undoing or keeping session changes.

use crate::error::AppResult;
use crate::fs::resolve_repo_path;

use super::super::diff::{diff_from_manifest, release_path, verified_worker_delta};
use super::super::model::{CheckpointApplyResult, CheckpointStatus};
use super::super::restore::{
    git_head, path_contains_symlink, restore_one, stored_snapshot, worktree_snapshot, write_state,
};
use super::super::state::write_manifest;
use super::super::util::{project_root, same_cwd};
use super::CheckpointStore;

impl CheckpointStore {
    pub(in crate::checkpoint) fn apply(
        &self,
        session_id: &str,
        from_cwd: &str,
        to_cwd: &str,
    ) -> AppResult<CheckpointApplyResult> {
        let manifest = self
            .load_matching(session_id, from_cwd)?
            .ok_or("This worker has no recoverable change checkpoint")?;
        let from_root = project_root(from_cwd)?;
        let to_root = project_root(to_cwd)?;
        if same_cwd(from_cwd, to_cwd) {
            return Err("An isolated worker cannot be integrated into itself".into());
        }
        if git_head(&from_root)? != git_head(&to_root)? {
            return Err(
                "The worker or lead branch moved while this task was running. The worker worktree was kept for manual review."
                    .into(),
            );
        }
        let dir = self.session_dir(session_id);
        let changed = verified_worker_delta(&dir, &from_root, &manifest)?;

        // Preflight every path before writing any of them. A retry may see a
        // mixture of before/after states if the app stopped during a previous
        // application; both are safe and make this operation idempotent.
        let mut already_applied = 0;
        for relative in &changed {
            if path_contains_symlink(&to_root, relative) {
                return Err(format!(
                    "Cannot integrate {relative}: the target path contains a symbolic link. The worker worktree was kept."
                ).into());
            }
            let before = manifest
                .files
                .get(relative)
                .copied()
                .ok_or_else(|| format!("Missing original snapshot for {relative}"))?;
            let after = manifest
                .after
                .get(relative)
                .copied()
                .ok_or_else(|| format!("Missing worker snapshot for {relative}"))?;
            let target = worktree_snapshot(&to_root, relative);
            let before_state = stored_snapshot(&dir, relative, before, false);
            let after_state = stored_snapshot(&dir, relative, after, true);
            if target == after_state {
                already_applied += 1;
            } else if target != before_state {
                return Err(format!(
                    "Cannot integrate {relative}: the lead checkout changed since this worker started. The worker worktree was kept."
                ).into());
            }
        }

        for relative in &changed {
            let after = manifest
                .after
                .get(relative)
                .copied()
                .ok_or_else(|| format!("Missing worker snapshot for {relative}"))?;
            let target = worktree_snapshot(&to_root, relative);
            let after_state = stored_snapshot(&dir, relative, after, true);
            if target != after_state {
                write_state(&to_root, relative, after_state.0, after_state.1)?;
            }
        }
        Ok(CheckpointApplyResult {
            files: changed,
            already_applied,
        })
    }

    pub(in crate::checkpoint) fn cleanup_safe(
        &self,
        session_id: &str,
        cwd: &str,
    ) -> AppResult<bool> {
        let Some(manifest) = self.load_matching(session_id, cwd)? else {
            return Ok(false);
        };
        let root = project_root(cwd)?;
        Ok(
            verified_worker_delta(&self.session_dir(session_id), &root, &manifest)
                .map(|changed| changed.is_empty())
                .unwrap_or(false),
        )
    }

    pub(in crate::checkpoint) fn undo(
        &self,
        session_id: &str,
        cwd: &str,
        relative: Option<&str>,
    ) -> AppResult<CheckpointStatus> {
        if let Some(status) = self.undo_turn(session_id, cwd, relative)? {
            return Ok(status);
        }
        let Some(mut manifest) = self.load_matching(session_id, cwd)? else {
            return Ok(CheckpointStatus::default());
        };
        let root = project_root(cwd)?;
        let dir = self.session_dir(session_id);
        let foreign_touched = self.foreign_touched_paths(cwd, session_id);
        let changed = diff_from_manifest(&dir, &root, &manifest, &foreign_touched);
        if let Some(relative) = relative {
            let relative = resolve_repo_path(&root, relative)?;
            let Some(file) = changed.files.iter().find(|file| file.relative == relative) else {
                return self.status(session_id, cwd);
            };
            if !file.undoable {
                return Err(format!(
                    "Cannot safely undo {relative}: it changed outside this session"
                )
                .into());
            }
            restore_one(&dir, &root, &manifest, &relative)?;
            release_path(&mut manifest, &relative);
            write_manifest(&dir, &manifest)?;
            return self.status(session_id, cwd);
        }
        if changed.files.iter().any(|file| !file.undoable) {
            return Err(
                "Cannot safely undo all: one or more files changed outside this session".into(),
            );
        }
        for file in &changed.files {
            restore_one(&dir, &root, &manifest, &file.relative)?;
        }
        let _ = std::fs::remove_dir_all(&dir);
        Ok(CheckpointStatus::default())
    }

    pub(in crate::checkpoint) fn keep(
        &self,
        session_id: &str,
        cwd: &str,
        relative: Option<&str>,
    ) -> AppResult<CheckpointStatus> {
        if let Some(status) = self.keep_turn(session_id, cwd, relative)? {
            return Ok(status);
        }
        let Some(mut manifest) = self.load_matching(session_id, cwd)? else {
            return Ok(CheckpointStatus::default());
        };
        let root = project_root(cwd)?;
        let dir = self.session_dir(session_id);
        let Some(relative) = relative else {
            let _ = std::fs::remove_dir_all(&dir);
            return Ok(CheckpointStatus::default());
        };
        let relative = resolve_repo_path(&root, relative)?;
        release_path(&mut manifest, &relative);
        write_manifest(&dir, &manifest)?;
        self.status(session_id, cwd)
    }

    pub(in crate::checkpoint) fn forget(&self, session_id: &str) -> AppResult<()> {
        self.forget_turns(session_id)?;
        let dir = self.session_dir(session_id);
        if dir.exists() {
            std::fs::remove_dir_all(dir).map_err(|e| e.to_string())?;
        }
        Ok(())
    }

    /// Delete a session's snapshots and refs from outside this module.
    /// Best effort at the call site: a failure must not keep the session row.
    pub(crate) fn forget_session(&self, session_id: &str) -> AppResult<()> {
        self.exclusive(|store| store.forget(session_id))
    }
}
