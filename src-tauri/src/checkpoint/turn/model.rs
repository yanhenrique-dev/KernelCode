//! Persisted turn review and snapshot types.

use std::collections::BTreeSet;

use serde::{Deserialize, Serialize};

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct RecordedTurn {
    pub(super) id: String,
    pub(super) before: Option<String>,
    pub(super) after: Option<String>,
    pub(super) head: Option<String>,
    pub(super) shared: bool,
    pub(super) error: Option<String>,
    #[serde(default)]
    pub(super) dismissed: BTreeSet<String>,
    /// Files reported by this session's successful structured edit tools.
    /// Older shared snapshots have no attribution evidence and stay out of the card.
    #[serde(default)]
    pub(super) edited: BTreeSet<String>,
}

#[derive(Serialize, Deserialize)]
pub(super) struct TurnReview {
    pub(super) cwd: String,
    pub(super) repo: String,
    pub(super) active: Option<RecordedTurn>,
    pub(super) latest: Option<RecordedTurn>,
}

#[derive(Serialize, Deserialize)]
pub(super) struct SavedTurn {
    pub(super) cwd: String,
    pub(super) repo: String,
    pub(super) turn: RecordedTurn,
}

#[derive(Clone, PartialEq, Eq)]
pub(super) struct Blob {
    pub(super) mode: String,
    pub(super) oid: String,
}

pub(super) struct Change {
    pub(super) relative: String,
    pub(super) before: Option<Blob>,
    pub(super) after: Option<Blob>,
    pub(super) status: String,
    pub(super) additions: i64,
    pub(super) deletions: i64,
}
