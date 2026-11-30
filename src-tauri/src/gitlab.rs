//! GitLab integration.
//!
//! This file is only the facade. The surface is split by responsibility:
//! `model` owns the wire types, `config` the token storage, `http` the
//! authorized JSON exchange, `remote` the host/project resolution and API
//! paths, `issues` the work-item endpoints and parsers, `merge_requests` the
//! merge-request diff fallback, `commands` the nine Tauri entry points, and
//! `tests` pins their behavior.
//!
//! The re-exports keep the exact paths `commands::source_control` and `lib.rs`
//! already use, including the companion macros that `#[tauri::command]`
//! generates beside each function for `generate_handler!`.

mod commands;
mod config;
mod http;
mod issues;
mod merge_requests;
mod model;
mod remote;
#[cfg(test)]
mod tests;

pub(crate) use commands::*;
#[allow(
    unused_imports,
    reason = "the facade keeps the GitLab wire types part of the crate interface"
)]
pub(crate) use model::{
    GitlabAssignee, GitlabLabel, GitlabMrDiff, GitlabMrFile, GitlabStatus, GitlabWorkItem,
    GitlabWorkItemComment, GitlabWorkItemDetails, GitlabWorkItemThread,
};
