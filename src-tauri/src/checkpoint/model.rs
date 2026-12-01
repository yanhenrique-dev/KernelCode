//! Checkpoint wire and on-disk model types.

use std::collections::{BTreeMap, BTreeSet};

use serde::{Deserialize, Serialize};

use crate::error::AppError;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Manifest {
    pub(super) cwd: String,
    pub(super) files: BTreeMap<String, SnapshotKind>,
    #[serde(default)]
    pub(super) touched: BTreeSet<String>,
    #[serde(default)]
    pub(super) tracked: BTreeSet<String>,
    /// Paths captured before a structured edit started. Only these are safe
    /// candidates for Undo.
    #[serde(default)]
    pub(super) prepared: BTreeSet<String>,
    /// Worktree contents immediately after the session's latest edit.
    #[serde(default)]
    pub(super) after: BTreeMap<String, SnapshotKind>,
    /// Stable line counts for the session-owned before/after pair.
    #[serde(default)]
    pub(super) stats: BTreeMap<String, ChangeStats>,
    /// Paths whose contents changed between two edits by this session.
    #[serde(default)]
    pub(super) diverged: BTreeSet<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub(super) struct ChangeStats {
    pub(super) status: String,
    pub(super) additions: i64,
    pub(super) deletions: i64,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub(crate) enum SnapshotKind {
    Contents,
    Missing,
    Skipped,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum FileState {
    Contents(Vec<u8>),
    Missing,
    Skipped,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CheckpointFile {
    pub path: String,
    pub relative: String,
    pub status: String,
    pub additions: i64,
    pub deletions: i64,
    /// False when the file changed between this session's own edit snapshots,
    /// so its net line ownership cannot be reconstructed exactly.
    pub exact: bool,
    pub undoable: bool,
}

/// Longest prefix a caller may read from a checkpoint error to tell "the saved
/// snapshot is gone" apart from "git failed". The rest of the message is for
/// the log, never for the review card.
pub(crate) const CHECKPOINT_EXPIRED: &str = "checkpoint-expired";

pub(super) fn expired(message: impl std::fmt::Display) -> AppError {
    AppError::from(format!("{CHECKPOINT_EXPIRED}: {message}"))
}

pub(crate) fn is_expired(error: &AppError) -> bool {
    error.to_string().starts_with(CHECKPOINT_EXPIRED)
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub struct CheckpointStatus {
    pub files: Vec<CheckpointFile>,
    /// The turn's saved snapshot objects are gone from the repository, so this
    /// review cannot be rebuilt. The next turn starts from a fresh baseline.
    #[serde(default)]
    pub stale: bool,
    /// The turn ended without its final checkpoint, so no review can be
    /// rebuilt yet. The UI can offer to continue instead of reporting failure.
    #[serde(default)]
    pub interrupted: bool,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CheckpointFileDiff {
    pub path: String,
    pub relative: String,
    pub status: String,
    pub original: String,
    pub current: String,
    pub binary: bool,
    pub too_large: bool,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CheckpointApplyResult {
    pub files: Vec<String>,
    pub already_applied: usize,
}
