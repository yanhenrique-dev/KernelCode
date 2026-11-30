//! Azure DevOps integration.
//!
//! This file is only the facade. The surface is split by responsibility:
//! `model` owns the wire types, `config` the PAT storage, `http` the authorized
//! JSON exchange, `remote` the URL/remote resolution and validation, `work_items`
//! the Boards endpoints, `pull_requests` the pull-request endpoints and diff
//! assembly, `diff` the hunk generation, and `commands` the nine Tauri entry
//! points. `tests` pins their behavior.
//!
//! The re-exports keep the exact paths `commands::source_control` and `lib.rs`
//! already use, including the companion macros that `#[tauri::command]`
//! generates beside each function for `generate_handler!`.

mod commands;
mod config;
mod diff;
mod http;
mod model;
mod pull_requests;
mod remote;
#[cfg(test)]
mod tests;
mod work_items;

pub(crate) use commands::*;
#[allow(
    unused_imports,
    reason = "the facade keeps the Azure DevOps wire types part of the crate interface"
)]
pub(crate) use model::{
    AzureDevOpsAssignee, AzureDevOpsLabel, AzureDevOpsMrDiff, AzureDevOpsMrFile, AzureDevOpsStatus,
    AzureDevOpsWorkItem, AzureDevOpsWorkItemComment, AzureDevOpsWorkItemDetails,
    AzureDevOpsWorkItemThread,
};
