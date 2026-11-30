//! Notes and note-backed artifacts.
//!
//! This file is only the facade. The surface is split by responsibility:
//! `model` owns the wire and input types, `storage` the SQLite persistence,
//! `slug` the title/tag normalization and slug allocation, `agent` the
//! project-scoped read surface for the notes-only agent, `assets` the image
//! files on disk, and `commands` the eight Tauri entry points. `tests` pins
//! their behavior.
//!
//! The re-exports keep the exact paths `commands::sessions`, `artifacts`,
//! `session_store::migrations` and `lib.rs` already use, including the
//! companion macros that `#[tauri::command]` generates beside each function
//! for `generate_handler!`.

mod agent;
mod assets;
mod commands;
mod model;
mod slug;
mod storage;
#[cfg(test)]
mod tests;

#[allow(
    unused_imports,
    reason = "the facade keeps the notes agent surface part of the crate interface"
)]
pub(crate) use agent::{in_project_scope, list_notes_for_agent, read_note_for_agent};
pub(crate) use commands::*;
#[allow(
    unused_imports,
    reason = "the facade keeps the notes wire types part of the crate interface"
)]
pub(crate) use model::{
    AgentNote, AgentNoteDetail, Note, NoteImageAsset, NoteUpsert, AGENT_BODY_CHARS,
};
#[allow(
    unused_imports,
    reason = "the facade keeps the artifact persistence helpers on the notes path"
)]
pub(crate) use storage::{ensure_notes_table, upsert_content};
