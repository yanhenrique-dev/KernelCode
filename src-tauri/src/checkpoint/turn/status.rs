//! Review status and per-file exact diffs for a completed turn.

use std::path::{Path, PathBuf};

use crate::error::AppResult;
use crate::fs::path_to_js;

use super::super::{
    state_is_binary, state_text, CheckpointFile, CheckpointFileDiff, CheckpointStatus,
    CheckpointStore, FileState,
};
use super::git::current_head;
use super::paths::{completed_turn, resolve_turn_path};
use super::review::write_review;
use super::snapshot::{changes, read_blob, resolved_turn_paths, restorable};

impl CheckpointStore {
    pub(in crate::checkpoint) fn turn_status(
        &self,
        session_id: &str,
        cwd: &str,
    ) -> AppResult<Option<CheckpointStatus>> {
        let Some(mut review) = self.matching_turn_review(session_id, cwd)? else {
            return Ok(None);
        };
        // The last checkpoint never landed. This is a state to recover from,
        // not a failed review; a recorded turn error still takes precedence.
        if review
            .active
            .as_ref()
            .is_some_and(|active| active.error.is_none())
        {
            return Ok(Some(CheckpointStatus {
                interrupted: true,
                ..CheckpointStatus::default()
            }));
        }
        let turn = completed_turn(&review)?;
        let root = PathBuf::from(&review.cwd);
        let head = current_head(&root);
        let recorded = match changes(&root, turn) {
            Ok(recorded) => recorded,
            // Nothing can be rebuilt from a snapshot git no longer has, so
            // the card says so instead of printing git's diagnosis.
            Err(error) if super::super::is_expired(&error) => {
                return Ok(Some(CheckpointStatus {
                    stale: true,
                    ..CheckpointStatus::default()
                }));
            }
            Err(error) => return Err(error),
        };
        let resolved = resolved_turn_paths(&root, turn, &recorded, head.as_deref())?;
        if !resolved.is_empty() {
            // Dismiss accepted work durably so later edits cannot resurrect
            // this turn's card. Its saved snapshots remain available to review.
            let latest = review
                .latest
                .as_mut()
                .ok_or_else(|| "Checkpoint review has no latest turn".to_string())?;
            latest.dismissed.extend(resolved);
            write_review(&self.session_dir(session_id), &review)?;
        }
        let turn = completed_turn(&review)?;
        let can_restore =
            !turn.shared && head == turn.head && self.active_turns(&root, session_id)?.is_empty();
        let files = recorded
            .into_iter()
            .filter(|change| !turn.dismissed.contains(&change.relative))
            .filter(|change| !turn.shared || turn.edited.contains(&change.relative))
            .map(|change| {
                let undoable = can_restore && restorable(&root, &change);
                CheckpointFile {
                    path: path_to_js(&root.join(&change.relative)),
                    relative: change.relative,
                    status: change.status,
                    additions: change.additions,
                    deletions: change.deletions,
                    exact: true,
                    undoable,
                }
            })
            .collect();
        Ok(Some(CheckpointStatus {
            files,
            stale: false,
            interrupted: false,
        }))
    }

    pub(in crate::checkpoint) fn turn_file_diff(
        &self,
        session_id: &str,
        cwd: &str,
        relative: &str,
    ) -> AppResult<Option<CheckpointFileDiff>> {
        let Some(review) = self.matching_turn_review(session_id, cwd)? else {
            return Ok(None);
        };
        let turn = completed_turn(&review)?;
        let root = Path::new(&review.cwd);
        let relative = resolve_turn_path(relative)?;
        let change = changes(root, turn)?
            .into_iter()
            .find(|change| change.relative == relative)
            .ok_or("This file did not change during the recorded turn")?;
        let original = read_blob(root, change.before.as_ref())?;
        let current = read_blob(root, change.after.as_ref())?;
        let too_large =
            matches!(original, FileState::Skipped) || matches!(current, FileState::Skipped);
        let binary = state_is_binary(&original) || state_is_binary(&current);
        let (original, current) = if too_large || binary {
            (String::new(), String::new())
        } else {
            (state_text(original), state_text(current))
        };
        Ok(Some(CheckpointFileDiff {
            path: path_to_js(&root.join(&relative)),
            relative,
            status: change.status,
            original,
            current,
            binary,
            too_large,
        }))
    }
}
