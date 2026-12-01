//! Git-backed recordings of workspace changes during a turn. These snapshots
//! record what changed. Shared reviews require successful edit evidence for
//! each displayed file, without inferring which process owns individual lines.
//!
//! This file is only the facade. The surface is split by responsibility:
//! `model` owns the persisted review and change types, `recording` the turn
//! lifecycle, `snapshot` the changed-file reconstruction and restore checks,
//! `paths` the ref names and path validation, `git` the Git plumbing, `review`
//! the durable metadata I/O, `status` the review status and file diffs,
//! `apply` the dismiss, undo and forget operations, and `tests` pins their
//! behavior.
//!
//! The re-exports keep the names the inline test module already uses.

mod apply;
mod git;
mod model;
mod paths;
mod recording;
mod review;
mod snapshot;
mod status;
#[cfg(test)]
mod tests;

#[cfg(test)]
use std::path::PathBuf;

#[cfg(test)]
use super::{file_mode, CheckpointStore};

#[cfg(test)]
use git::{run_git, valid_oid};
#[cfg(test)]
use paths::turn_ref;
#[cfg(test)]
use review::{read_review, write_review};
