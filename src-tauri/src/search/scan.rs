//! Filesystem fallback scan for projects without a usable Git index.
//!
//! It walks the tracked/visible file list, applies include/exclude globs, skips
//! oversized and binary files, and stops after `MAX_MATCHES` hits.

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};

use crate::error::AppResult;
use crate::fs::{list_project_files_sync_cancellable, MAX_TEXT_FILE_BYTES};

use super::matcher::find_on_line;
use super::model::{SearchMatch, SearchOptions, SearchResult, MAX_FILE_BYTES, MAX_MATCHES};
use super::paths::{glob_tokens, matches_pathspec};

pub(super) fn scan_files(
    root: &Path,
    options: &SearchOptions,
    query: &str,
    cancel: &AtomicBool,
) -> AppResult<SearchResult> {
    if options.regex || cancel.load(Ordering::Acquire) {
        return Ok(SearchResult {
            matches: Vec::new(),
            truncated: false,
        });
    }

    let files = list_project_files_sync_cancellable(&root.to_string_lossy(), Some(cancel))?;
    if cancel.load(Ordering::Acquire) {
        return Ok(SearchResult {
            matches: Vec::new(),
            truncated: false,
        });
    }
    let include = glob_tokens(&options.include);
    let exclude = glob_tokens(&options.exclude);
    let needle = if options.case_sensitive {
        query.to_string()
    } else {
        query.to_lowercase()
    };

    let mut matches = Vec::new();
    let mut truncated = false;

    'files: for file in files {
        if cancel.load(Ordering::Acquire) {
            return Ok(SearchResult {
                matches: Vec::new(),
                truncated: false,
            });
        }
        if !matches_pathspec(&file.relative, &include, &exclude) {
            continue;
        }
        let path = PathBuf::from(&file.path);
        let Ok(meta) = std::fs::metadata(&path) else {
            continue;
        };
        if !meta.is_file() || meta.len() > MAX_FILE_BYTES.min(MAX_TEXT_FILE_BYTES) {
            continue;
        }
        let Ok(bytes) = std::fs::read(&path) else {
            continue;
        };
        if bytes.contains(&0) {
            continue;
        }
        let Ok(content) = String::from_utf8(bytes) else {
            continue;
        };

        for (index, line) in content.lines().enumerate() {
            if let Some(column) = find_on_line(line, &needle, options) {
                matches.push(SearchMatch {
                    path: file.path.clone(),
                    relative: file.relative.clone(),
                    line: (index + 1) as u32,
                    column,
                    preview: line.to_string(),
                });
                if matches.len() >= MAX_MATCHES {
                    truncated = true;
                    break 'files;
                }
            }
        }
    }

    Ok(SearchResult { matches, truncated })
}
