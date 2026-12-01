//! Link previews fetched in the native host.
//!
//! This file is only the facade. `model` owns the wire types and the fetched
//! resource, `http` the pinned public-address fetch loop and its limits,
//! `parse` the URL, HTML, Open Graph and icon parsing, `commands` the Tauri
//! entry point, and `tests` pins their behavior.
//!
//! The re-exports keep the exact paths `commands::files` and `lib.rs` already
//! use, including the companion macro that `#[tauri::command]` generates
//! beside the command for `generate_handler!`.

mod commands;
mod http;
mod model;
mod parse;
#[cfg(test)]
mod tests;

pub(crate) use commands::*;
#[allow(
    unused_imports,
    reason = "the facade keeps the link preview wire type part of the crate interface"
)]
pub(crate) use model::LinkPreviewMetadata;
