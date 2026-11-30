//! Jira integration.
//!
//! This file is only the facade. The surface is split by responsibility:
//! `model` owns the wire types, `config` the site normalization and token
//! storage, `http` the authorized JSON exchange, `issues` the JQL and response
//! parsers, `adf` the Atlassian Document Format conversion, `commands` the
//! seven Tauri entry points, and `tests` pins their behavior.
//!
//! The re-exports keep the exact paths `commands::source_control` and `lib.rs`
//! already use, including the companion macros that `#[tauri::command]`
//! generates beside each function for `generate_handler!`.

mod adf;
mod commands;
mod config;
mod http;
mod issues;
mod model;
#[cfg(test)]
mod tests;

pub(crate) use commands::*;
#[allow(
    unused_imports,
    reason = "the facade keeps the Jira wire types part of the crate interface"
)]
pub(crate) use model::{
    JiraAssignee, JiraIssue, JiraIssueComment, JiraIssueDetails, JiraIssueThread, JiraLabel,
    JiraProject, JiraStatus,
};
