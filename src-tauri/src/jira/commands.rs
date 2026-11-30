//! The seven Tauri commands exposed for Jira.
//!
//! Each command keeps its original validation, request and error wording; the
//! work is delegated to the transport, parser and store modules.

use serde_json::json;
use tauri::AppHandle;

use crate::error::AppResult;

use super::adf::text_to_adf;
use super::config::{
    delete_config, normalize_jira_site, read_config, require_config, status_for, write_config,
};
use super::http::{jira_get, jira_post};
use super::issues::{
    comment_url, fetch_jira_projects, issue_jql, parse_jira_issue_details, parse_jira_issue_thread,
    parse_jira_issues, require_issue_key, string_field,
};
use super::model::{
    JiraConfig, JiraIssue, JiraIssueDetails, JiraIssueThread, JiraProject, JiraStatus,
};

const DEFAULT_LIMIT: u32 = 40;
const COMMENT_LIMIT: u32 = 50;
const ISSUE_FIELDS: [&str; 6] = [
    "summary", "status", "updated", "labels", "assignee", "project",
];

#[tauri::command(async)]
pub(crate) fn jira_status(app: AppHandle) -> AppResult<JiraStatus> {
    let config = read_config(&app)?;
    Ok(status_for(config.as_ref()))
}

#[tauri::command]
pub(crate) async fn jira_set_config(
    app: AppHandle,
    site: String,
    email: String,
    token: String,
) -> AppResult<JiraStatus> {
    tauri::async_runtime::spawn_blocking(move || {
        let token = token.trim().to_string();
        if token.is_empty() {
            delete_config(&app)?;
            return Ok(status_for(None));
        }
        let email = email.trim().to_string();
        if email.is_empty() || !email.contains('@') {
            return Err("Enter the email address of your Atlassian account".into());
        }
        let config = JiraConfig {
            site: normalize_jira_site(&site)?,
            email,
            token,
        };
        let myself = jira_get(&config, "/rest/api/3/myself")?;
        if string_field(&myself, "accountId")
            .unwrap_or_default()
            .is_empty()
        {
            return Err("Jira did not return the current user".into());
        }
        write_config(&app, &config)?;
        Ok(status_for(Some(&config)))
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
pub(crate) async fn jira_list_projects(app: AppHandle) -> AppResult<Vec<JiraProject>> {
    tauri::async_runtime::spawn_blocking(move || {
        let config = require_config(&app)?;
        fetch_jira_projects(|start| {
            jira_get(
                &config,
                &format!("/rest/api/3/project/search?maxResults=100&orderBy=name&startAt={start}"),
            )
        })
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
pub(crate) async fn jira_list_issues(
    app: AppHandle,
    assigned_to_me: bool,
    state: String,
    project_ids: Vec<String>,
    limit: Option<u32>,
) -> AppResult<Vec<JiraIssue>> {
    tauri::async_runtime::spawn_blocking(move || {
        let Some(config) = read_config(&app)? else {
            return Ok(Vec::new());
        };
        let limit = limit.unwrap_or(DEFAULT_LIMIT).clamp(1, 100);
        let jql = issue_jql(assigned_to_me, &state, &project_ids);
        let data = jira_post(
            &config,
            "/rest/api/3/search/jql",
            &json!({ "jql": jql, "maxResults": limit, "fields": ISSUE_FIELDS }),
        )?;
        parse_jira_issues(&data, &config.site)
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
pub(crate) async fn jira_issue_details(app: AppHandle, key: String) -> AppResult<JiraIssueDetails> {
    tauri::async_runtime::spawn_blocking(move || {
        let config = require_config(&app)?;
        let key = require_issue_key(&key)?;
        let data = jira_get(
            &config,
            &format!("/rest/api/3/issue/{key}?fields=description,reporter,creator,assignee"),
        )?;
        parse_jira_issue_details(&data)
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
pub(crate) async fn jira_issue_thread(app: AppHandle, key: String) -> AppResult<JiraIssueThread> {
    tauri::async_runtime::spawn_blocking(move || {
        let config = require_config(&app)?;
        let key = require_issue_key(&key)?;
        // Newest first so a long thread keeps its latest comments; re-sorted below.
        let data = jira_get(
            &config,
            &format!("/rest/api/3/issue/{key}/comment?maxResults={COMMENT_LIMIT}&orderBy=-created"),
        )?;
        parse_jira_issue_thread(&data, &config.site, key)
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
pub(crate) async fn jira_issue_comment(
    app: AppHandle,
    key: String,
    body: String,
) -> AppResult<String> {
    tauri::async_runtime::spawn_blocking(move || {
        let config = require_config(&app)?;
        let key = require_issue_key(&key)?;
        let body = body.trim();
        if body.is_empty() {
            return Err("Comment cannot be empty".into());
        }
        let data = jira_post(
            &config,
            &format!("/rest/api/3/issue/{key}/comment"),
            &json!({ "body": text_to_adf(body) }),
        )?;
        let id = string_field(&data, "id").unwrap_or_default();
        if id.is_empty() {
            return Err("Could not post Jira comment".into());
        }
        Ok(comment_url(&config.site, key, &id))
    })
    .await
    .map_err(|error| error.to_string())?
}
