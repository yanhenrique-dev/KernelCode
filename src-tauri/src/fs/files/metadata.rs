//! Metadata for open editors and attachments selected in the composer.

use std::time::UNIX_EPOCH;

use serde::Serialize;

use crate::fs::{expand_home, path_to_js};

pub(super) const MAX_STAT_FILES: usize = 64;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileMtime {
    pub(crate) path: String,
    pub(crate) mtime_ms: Option<u64>,
}

pub(super) fn file_mtime_ms(meta: &std::fs::Metadata) -> Option<u64> {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        // `as_millis()` is u128; a bare `as u64` would wrap on an absurd
        // (corrupt or hand-crafted) mtime. Clamp instead.
        .and_then(|d| u64::try_from(d.as_millis()).ok())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PathInfo {
    pub path: String,
    pub name: String,
    pub size: u64,
    pub is_dir: bool,
}

pub(super) fn inspect_path_sync(path: &str) -> Option<PathInfo> {
    let path = expand_home(path);
    let meta = std::fs::metadata(&path).ok()?;
    let name = path
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or(path.to_str().unwrap_or("attachment"))
        .to_string();
    Some(PathInfo {
        path: path_to_js(&path),
        name,
        size: meta.len(),
        is_dir: meta.is_dir(),
    })
}
