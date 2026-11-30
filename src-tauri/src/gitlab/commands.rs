//! The nine Tauri commands exposed for GitLab.
//!
//! Each command keeps its original validation, request and error wording; the
//! work is delegated to the transport, parser, remote and store modules.

use serde_json::Value;
use tauri::AppHandle;

use crate::error::AppResult;

use super::config::{delete_config, read_config, require_config, write_config};
use super::http::gitlab_get;
use super::issues::{
    gitlab_list_todos_for, gitlab_list_work_items_for, gitlab_work_item_comment_for,
    gitlab_work_item_details_for, gitlab_work_item_thread_for,
};
use super::merge_requests::gitlab_mr_diff_for;
use super::model::{
    GitlabConfig, GitlabMrDiff, GitlabStatus, GitlabWorkItem, GitlabWorkItemDetails,
    GitlabWorkItemThread,
};
use super::remote::{
    expand_home, gitlab_repo_for, normalize_gitlab_url, validate_repo, DEFAULT_GITLAB_URL,
};

const DEFAULT_LIMIT: u32 = 40;

#[tauri::command(async)]
pub(crate) fn gitlab_status(app: AppHandle) -> AppResult<GitlabStatus> {
    let config = read_config(&app)?;
    Ok(GitlabStatus {
        connected: config.is_some(),
        url: config
            .map(|config| config.url)
            .unwrap_or_else(|| DEFAULT_GITLAB_URL.into()),
    })
}

#[tauri::command]
pub(crate) async fn gitlab_set_config(
    app: AppHandle,
    url: String,
    token: String,
) -> AppResult<GitlabStatus> {
    tauri::async_runtime::spawn_blocking(move || {
        let url = normalize_gitlab_url(&url)?;
        let token = token.trim().to_string();
        if token.is_empty() {
            delete_config(&app)?;
            return Ok(GitlabStatus {
                connected: false,
                url,
            });
        }
        let config = GitlabConfig { url, token };
        let response = gitlab_get(&config, "/user")?;
        if response.value.get("id").and_then(Value::as_i64).is_none() {
            return Err("GitLab did not return the current user".into());
        }
        write_config(&app, &config)?;
        Ok(GitlabStatus {
            connected: true,
            url: config.url,
        })
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
pub(crate) async fn gitlab_repo(app: AppHandle, cwd: String) -> AppResult<String> {
    tauri::async_runtime::spawn_blocking(move || {
        let config = require_config(&app)?;
        gitlab_repo_for(&expand_home(&cwd), &config.url)
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
pub(crate) async fn gitlab_list_work_items(
    app: AppHandle,
    cwd: String,
    kind: String,
    assigned_to_me: bool,
    state: String,
    limit: Option<u32>,
) -> AppResult<Vec<GitlabWorkItem>> {
    tauri::async_runtime::spawn_blocking(move || {
        let config = require_config(&app)?;
        let repo = gitlab_repo_for(&expand_home(&cwd), &config.url)?;
        gitlab_list_work_items_for(
            &config,
            &repo,
            &kind,
            assigned_to_me,
            &state,
            limit.unwrap_or(DEFAULT_LIMIT),
        )
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
pub(crate) async fn gitlab_list_todos(
    app: AppHandle,
    kind: String,
    limit: Option<u32>,
) -> AppResult<Vec<GitlabWorkItem>> {
    tauri::async_runtime::spawn_blocking(move || {
        let config = require_config(&app)?;
        gitlab_list_todos_for(&config, &kind, limit.unwrap_or(DEFAULT_LIMIT))
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
pub(crate) async fn gitlab_work_item_details(
    app: AppHandle,
    repo: String,
    kind: String,
    number: i64,
) -> AppResult<GitlabWorkItemDetails> {
    tauri::async_runtime::spawn_blocking(move || {
        let config = require_config(&app)?;
        let repo = validate_repo(&repo)?;
        gitlab_work_item_details_for(&config, &repo, &kind, number)
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
pub(crate) async fn gitlab_work_item_thread(
    app: AppHandle,
    repo: String,
    kind: String,
    number: i64,
) -> AppResult<GitlabWorkItemThread> {
    tauri::async_runtime::spawn_blocking(move || {
        let config = require_config(&app)?;
        let repo = validate_repo(&repo)?;
        gitlab_work_item_thread_for(&config, &repo, &kind, number)
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
pub(crate) async fn gitlab_work_item_comment(
    app: AppHandle,
    repo: String,
    kind: String,
    number: i64,
    body: String,
) -> AppResult<String> {
    tauri::async_runtime::spawn_blocking(move || {
        let config = require_config(&app)?;
        let repo = validate_repo(&repo)?;
        gitlab_work_item_comment_for(&config, &repo, &kind, number, &body)
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
pub(crate) async fn gitlab_mr_diff(
    app: AppHandle,
    repo: String,
    number: i64,
) -> AppResult<GitlabMrDiff> {
    tauri::async_runtime::spawn_blocking(move || {
        let config = require_config(&app)?;
        let repo = validate_repo(&repo)?;
        gitlab_mr_diff_for(&config, &repo, number)
    })
    .await
    .map_err(|error| error.to_string())?
}
