//! The two Tauri commands exposed for project search.
//!
//! `search_project` owns the async boundary and cancellation token lifecycle;
//! the blocking work stays in `engine` and its sibling modules.

use crate::error::{AppError, AppResult};
use crate::fs::expand_home;

use super::cache::{begin_search, cancel_search, finish_search};
use super::engine::search_project_sync;
use super::model::{SearchOptions, SearchResult};

#[tauri::command]
pub fn cancel_project_search(cwd: String, search_id: String) {
    cancel_search(&expand_home(&cwd), &search_id);
}

#[tauri::command]
pub async fn search_project(options: SearchOptions) -> AppResult<SearchResult> {
    if options.query.trim().is_empty() {
        return Ok(SearchResult {
            matches: Vec::new(),
            truncated: false,
        });
    }
    let root = expand_home(&options.cwd);
    if !root.is_dir() {
        return Err(AppError::new(format!(
            "{}: Not a directory",
            root.display()
        )));
    }
    let search_id = options.search_id.clone();
    let token = begin_search(&root, &search_id);
    let result = match tauri::async_runtime::spawn_blocking({
        let root = root.clone();
        let token = token.clone();
        move || search_project_sync(&root, &options, &token)
    })
    .await
    {
        Ok(result) => result,
        Err(error) => {
            finish_search(&root, &search_id, &token);
            return Err(AppError::from(error.to_string()));
        }
    };
    finish_search(&root, &search_id, &token);
    result
}
