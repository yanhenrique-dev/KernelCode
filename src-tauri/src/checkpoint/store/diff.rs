//! Review diffs and test-only aggregate stats for a session.

use crate::error::AppResult;
use crate::fs::path_to_js;
use crate::fs::resolve_repo_path;
#[cfg(test)]
use crate::fs::{git_diff_files_for, GitDiffStats};
#[cfg(test)]
use std::collections::HashMap;

#[cfg(test)]
use super::super::diff::{diff_from_manifest_with, stats_from_status};
use super::super::model::{CheckpointFileDiff, FileState};
use super::super::state::{read_after_snapshot, read_snapshot, state_is_binary, state_text};
use super::super::util::project_root;
use super::CheckpointStore;

impl CheckpointStore {
    pub(in crate::checkpoint) fn file_diff(
        &self,
        session_id: &str,
        cwd: &str,
        relative: &str,
    ) -> AppResult<CheckpointFileDiff> {
        if let Some(diff) = self.turn_file_diff(session_id, cwd, relative)? {
            return Ok(diff);
        }
        let Some(manifest) = self.load_matching(session_id, cwd)? else {
            return Err("Session changes are no longer available".into());
        };
        let root = project_root(cwd)?;
        let relative = resolve_repo_path(&root, relative)?;
        if !manifest.touched.contains(&relative) || !manifest.prepared.contains(&relative) {
            return Err("This file was not changed by the session".into());
        }
        if manifest.diverged.contains(&relative) {
            return Err(
                "Exact lines are unavailable because the file changed between this session's edits"
                    .into(),
            );
        }

        let dir = self.session_dir(session_id);
        let before = manifest
            .files
            .get(&relative)
            .copied()
            .ok_or_else(|| "Session baseline is unavailable".to_string())?;
        let after = manifest
            .after
            .get(&relative)
            .copied()
            .ok_or_else(|| "Session result is unavailable".to_string())?;
        let original = read_snapshot(&dir, &relative, before);
        let current = read_after_snapshot(&dir, &relative, after);
        let too_large =
            matches!(original, FileState::Skipped) || matches!(current, FileState::Skipped);
        let binary = state_is_binary(&original) || state_is_binary(&current);
        let (original, current) = if binary || too_large {
            (String::new(), String::new())
        } else {
            (state_text(original), state_text(current))
        };
        let status = manifest
            .stats
            .get(&relative)
            .map(|stats| stats.status.clone())
            .unwrap_or_else(|| "modified".into());
        Ok(CheckpointFileDiff {
            path: path_to_js(&root.join(&relative)),
            relative,
            status,
            original,
            current,
            binary,
            too_large,
        })
    }

    /// Remaining git line counts for each session, using one working-tree index.
    #[cfg(test)]
    pub(in crate::checkpoint) fn stats_for_sessions(
        &self,
        cwd: &str,
        session_ids: &[String],
    ) -> AppResult<HashMap<String, GitDiffStats>> {
        let mut out = HashMap::new();
        if session_ids.is_empty() {
            return Ok(out);
        }
        let root = project_root(cwd)?;
        let index = git_diff_files_for(&root);
        for session_id in session_ids {
            let Some(manifest) = self.load_matching(session_id, cwd)? else {
                out.insert(session_id.clone(), GitDiffStats::default());
                continue;
            };
            let foreign_touched = self.foreign_touched_paths(cwd, session_id);
            let status = diff_from_manifest_with(
                &index,
                &self.session_dir(session_id),
                &root,
                &manifest,
                &foreign_touched,
            );
            out.insert(session_id.clone(), stats_from_status(&status));
        }
        Ok(out)
    }
}
