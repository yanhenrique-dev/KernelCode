//! Wire and input types shared by the notes commands, storage and agent surface.
//!
//! The derives and `camelCase` renames are the frontend and IPC contract; field
//! names must keep matching the TypeScript note model.

use serde::{Deserialize, Serialize};

pub(super) const TITLE_MAX: usize = 200;
pub(super) const BODY_MAX: usize = 1_000_000;
pub(super) const TAG_MAX: usize = 48;
pub(super) const TAGS_MAX: usize = 20;
pub(super) const IMAGE_MAX_BYTES: u64 = 20 * 1024 * 1024;
pub(super) const IMAGE_EXTENSIONS: [&str; 6] = ["png", "jpg", "jpeg", "gif", "webp", "svg"];
pub(super) const NOTE_ASSET_DIR: &str = "note-assets";

/// Cap for the notes-only agent read. Long notes keep a marker instead of
/// pushing arbitrary amounts of text into a session's context.
pub const AGENT_BODY_CHARS: usize = 32_000;
pub(super) const AGENT_PREVIEW_CHARS: usize = 160;
pub(super) const AGENT_LIST_MAX: usize = 100;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Note {
    pub id: String,
    pub slug: String,
    pub title: String,
    pub body: String,
    pub tags: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub source_session_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub source_cwd: Option<String>,
    /// The slug was generated for a note created without a title and is
    /// replaced once, from the first real title. Notes that predate this
    /// column, or were created with a title, keep their slug permanently.
    pub slug_pending: bool,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteUpsert {
    pub id: String,
    pub title: String,
    pub body: String,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default)]
    pub source_session_id: Option<String>,
    #[serde(default)]
    pub source_cwd: Option<String>,
    /// Set once the title is done being typed (blur/close), not on debounced
    /// saves, so a half-typed title doesn't become the permanent slug. Only
    /// affects notes whose slug is still pending.
    #[serde(default)]
    pub finalize_slug: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteImageAsset {
    pub name: String,
    pub markdown_path: String,
}

/// A note as exposed to a notes-only agent: metadata and a short text
/// preview. Bodies, images and base64 never appear in a list result.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentNote {
    pub id: String,
    pub slug: String,
    pub title: String,
    pub preview: String,
    pub tags: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub source_cwd: Option<String>,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentNoteDetail {
    pub id: String,
    pub slug: String,
    pub title: String,
    pub body: String,
    pub tags: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub source_cwd: Option<String>,
    pub updated_at: i64,
    pub truncated: bool,
}
