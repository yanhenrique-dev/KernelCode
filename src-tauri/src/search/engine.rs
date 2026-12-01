//! Engine selection: try `git grep`, then fall back to the filesystem scan.

use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};

use crate::error::{AppError, AppResult};

use super::git::git_grep;
use super::model::{SearchOptions, SearchResult};
use super::scan::scan_files;

pub(super) fn search_project_sync(
    root: &Path,
    options: &SearchOptions,
    cancel: &AtomicBool,
) -> AppResult<SearchResult> {
    let query = options.query.trim();
    if query.is_empty() || cancel.load(Ordering::Acquire) {
        return Ok(SearchResult {
            matches: Vec::new(),
            truncated: false,
        });
    }

    let git = git_grep(root, options, query, cancel);
    if git.is_none() && options.regex {
        // `scan_files` cannot evaluate a regex. Returning an empty result here
        // would look like "no matches" for a supported feature outside a repo.
        return Err(AppError::new(
            "Regex search requires a Git repository in this project.",
        ));
    }
    if let Some(result) = git {
        return Ok(result);
    }

    scan_files(root, options, query, cancel)
}
