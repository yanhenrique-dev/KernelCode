//! Skills discovery for the open project.
//!
//! This file is only the facade. `model` owns the type returned to the
//! frontend, `frontmatter` the YAML parser, `discovery` the roots, disabled
//! filtering and walk, `commands` the Tauri entry point, and `tests` pins the
//! parser and discovery behavior.
//!
//! The re-exports keep the exact paths `commands::sessions` and `lib.rs`
//! already use, including the companion macro that `#[tauri::command]`
//! generates beside `list_skills` for `generate_handler!`.

mod commands;
mod discovery;
mod frontmatter;
mod model;
#[cfg(test)]
mod tests;

pub(crate) use commands::*;
#[allow(
    unused_imports,
    reason = "the facade keeps the discovered skill type part of the skills path"
)]
pub(crate) use model::DiscoveredSkill;
