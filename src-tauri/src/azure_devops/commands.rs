//! The nine Tauri commands exposed for Azure DevOps.
//!
//! Each command keeps its original validation, request and error wording; the
//! work is delegated to the transport, parser, remote and config modules.

use tauri::AppHandle;

use crate::error::AppResult;

use super::config::{delete_config, read_config, require_config, write_config};
use super::http::azure_current_user_id;
use super::model::{
    AzureDevOpsConfig, AzureDevOpsMrDiff, AzureDevOpsStatus, AzureDevOpsWorkItem,
    AzureDevOpsWorkItemDetails, AzureDevOpsWorkItemThread,
};
use super::pull_requests::azure_devops_mr_diff_for;
use super::remote::{
    azure_devops_repo_for, expand_home, normalize_azure_devops_url, organization_from_url,
    validate_repo,
};
use super::work_items::{
    azure_devops_list_todos_for, azure_devops_list_work_items_for,
    azure_devops_work_item_comment_for, azure_devops_work_item_details_for,
    azure_devops_work_item_thread_for,
};

const DEFAULT_LIMIT: u32 = 40;

#[tauri::command(async)]
pub fn azure_devops_status(app: AppHandle) -> AppResult<AzureDevOpsStatus> {
    let config = read_config(&app)?;
    Ok(AzureDevOpsStatus {
        connected: config.is_some(),
        url: config
            .as_ref()
            .map(|config| config.url.clone())
            .unwrap_or_default(),
        organization: config
            .as_ref()
            .map(|config| organization_from_url(&config.url))
            .unwrap_or_default(),
    })
}

#[tauri::command]
pub async fn azure_devops_set_config(
    app: AppHandle,
    url: String,
    token: String,
) -> AppResult<AzureDevOpsStatus> {
    tauri::async_runtime::spawn_blocking(move || {
        let url = normalize_azure_devops_url(&url)?;
        let token = token.trim().to_string();
        if token.is_empty() {
            delete_config(&app)?;
            let organization = organization_from_url(&url);
            return Ok(AzureDevOpsStatus {
                connected: false,
                url,
                organization,
            });
        }
        let config = AzureDevOpsConfig { url, token };
        // Validates the PAT and fails fast on 401/203 (non-visualstudio passthrough).
        let user_id = azure_current_user_id(&config)?;
        if user_id.trim().is_empty() {
            return Err("Azure DevOps did not return the current user".into());
        }
        write_config(&app, &config)?;
        Ok(AzureDevOpsStatus {
            connected: true,
            organization: organization_from_url(&config.url),
            url: config.url,
        })
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn azure_devops_repo(app: AppHandle, cwd: String) -> AppResult<String> {
    tauri::async_runtime::spawn_blocking(move || {
        let config = require_config(&app)?;
        azure_devops_repo_for(&expand_home(&cwd), &config.url)
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn azure_devops_list_work_items(
    app: AppHandle,
    cwd: String,
    kind: String,
    assigned_to_me: bool,
    state: String,
    limit: Option<u32>,
) -> AppResult<Vec<AzureDevOpsWorkItem>> {
    tauri::async_runtime::spawn_blocking(move || {
        let config = require_config(&app)?;
        let repo = azure_devops_repo_for(&expand_home(&cwd), &config.url)?;
        azure_devops_list_work_items_for(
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
pub async fn azure_devops_list_todos(
    app: AppHandle,
    kind: String,
    limit: Option<u32>,
) -> AppResult<Vec<AzureDevOpsWorkItem>> {
    tauri::async_runtime::spawn_blocking(move || {
        let config = require_config(&app)?;
        azure_devops_list_todos_for(&config, &kind, limit.unwrap_or(DEFAULT_LIMIT))
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn azure_devops_work_item_details(
    app: AppHandle,
    repo: String,
    kind: String,
    number: i64,
) -> AppResult<AzureDevOpsWorkItemDetails> {
    tauri::async_runtime::spawn_blocking(move || {
        let config = require_config(&app)?;
        // Boards work items carry only the project name in `repo`, so per-kind
        // validation happens inside the helper instead of here.
        azure_devops_work_item_details_for(&config, &repo, &kind, number)
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn azure_devops_work_item_thread(
    app: AppHandle,
    repo: String,
    kind: String,
    number: i64,
) -> AppResult<AzureDevOpsWorkItemThread> {
    tauri::async_runtime::spawn_blocking(move || {
        let config = require_config(&app)?;
        azure_devops_work_item_thread_for(&config, &repo, &kind, number)
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn azure_devops_work_item_comment(
    app: AppHandle,
    repo: String,
    kind: String,
    number: i64,
    body: String,
) -> AppResult<String> {
    tauri::async_runtime::spawn_blocking(move || {
        let config = require_config(&app)?;
        azure_devops_work_item_comment_for(&config, &repo, &kind, number, &body)
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn azure_devops_mr_diff(
    app: AppHandle,
    repo: String,
    number: i64,
) -> AppResult<AzureDevOpsMrDiff> {
    tauri::async_runtime::spawn_blocking(move || {
        let config = require_config(&app)?;
        let repo = validate_repo(&repo)?;
        azure_devops_mr_diff_for(&config, &repo, number)
    })
    .await
    .map_err(|error| error.to_string())?
}
