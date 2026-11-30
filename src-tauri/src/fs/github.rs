//! GitHub commands backed by the `gh` CLI, plus the GraphQL/REST parsers
//! they share.
//!
//! This file is only the facade. The surface is split by responsibility:
//! `model` owns the wire types, `remote` the CLI status and repository/remote
//! resolution, `pulls` the PR status, creation and diff assembly, `checks` the
//! CI rollups and job details, `work_items` the issue and PR listing,
//! `comments` the thread/reply endpoints, `graphql` the GraphQL response
//! parsers, `process` the `gh` process plumbing, and `commands` the fifteen
//! Tauri entry points.
//!
//! The re-exports keep the exact paths `commands::source_control`, `fs` and
//! `lib.rs` already use, including the companion macros that `#[tauri::command]`
//! generates beside each function for `generate_handler!`.

mod checks;
mod commands;
mod comments;
mod diff;
mod graphql;
mod model;
mod process;
mod pulls;
mod remote;
mod work_items;

pub(crate) use commands::*;
pub(crate) use graphql::*;
pub use model::*;
pub(crate) use process::*;

#[allow(
    unused_imports,
    reason = "the facade keeps the GitHub parsers and helpers reachable from `fs`"
)]
pub(crate) use {checks::*, comments::*, diff::*, pulls::*, remote::*, work_items::*};
