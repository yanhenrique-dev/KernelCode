//! Search request/response wire types and the hard limits shared by the
//! Git-backed and filesystem-backed engines.

use serde::{Deserialize, Serialize};

pub(super) const MAX_MATCHES: usize = 500;
pub(super) const MAX_FILE_BYTES: u64 = 512 * 1024;
// ponytail: 4 MiB holds 500 normal previews; raise only if match previews stop being bounded.
pub(super) const MAX_GIT_GREP_BYTES: usize = 4 * 1024 * 1024;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchOptions {
    pub cwd: String,
    pub query: String,
    #[serde(default)]
    pub case_sensitive: bool,
    #[serde(default)]
    pub whole_word: bool,
    #[serde(default)]
    pub regex: bool,
    pub include: Option<String>,
    pub exclude: Option<String>,
    #[serde(default)]
    pub search_id: String,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct SearchMatch {
    pub path: String,
    pub relative: String,
    pub line: u32,
    pub column: u32,
    pub preview: String,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct SearchResult {
    pub matches: Vec<SearchMatch>,
    pub truncated: bool,
}
