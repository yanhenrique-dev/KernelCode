//! Linear integration.
//!
//! This file is only the facade. The surface is split by responsibility:
//! `model` owns the wire types, `graphql` the queries and envelope parsing,
//! `client` the authorized HTTP exchange, `issues` and `comments` the response
//! parsers, `store` the API-key file, `commands` the seven Tauri entry points,
//! and `tests` pins their behavior.
//!
//! The re-exports keep the exact paths `commands::source_control` and `lib.rs`
//! already use, including the companion macros that `#[tauri::command]`
//! generates beside each function for `generate_handler!`.

mod client;
mod commands;
mod comments;
mod graphql;
mod issues;
mod model;
mod store;
#[cfg(test)]
mod tests;

pub(crate) use commands::*;
#[allow(
    unused_imports,
    reason = "the facade keeps the Linear wire types part of the crate interface"
)]
pub(crate) use model::{
    LinearAssignee, LinearIssue, LinearIssueComment, LinearIssueDetails, LinearIssueThread,
    LinearLabel, LinearStatus, LinearTeam,
};
