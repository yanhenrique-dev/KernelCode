//! The seven Tauri commands exposed for Linear.
//!
//! Each command keeps its original validation, GraphQL call and error wording;
//! the work is delegated to the transport, parser and store modules.

use serde_json::{json, Value};
use tauri::AppHandle;

use crate::error::AppResult;

use super::client::graphql_with_token;
use super::comments::{parse_linear_comment_create, parse_linear_issue_thread, valid_linear_id};
use super::graphql::{
    issue_filter, COMMENT_CREATE_MUTATION, ISSUES_QUERY, ISSUE_COMMENTS_QUERY, ISSUE_QUERY,
    TEAMS_QUERY, VIEWER_QUERY,
};
use super::issues::{parse_linear_issue_details, parse_linear_issues, parse_linear_teams};
use super::model::{LinearIssue, LinearIssueDetails, LinearIssueThread, LinearStatus, LinearTeam};
use super::store::{delete_token, read_token, require_token, write_token};

const DEFAULT_LIMIT: u32 = 40;

#[tauri::command(async)]
pub(crate) fn linear_status(app: AppHandle) -> AppResult<LinearStatus> {
    Ok(LinearStatus {
        connected: read_token(&app)?.is_some(),
    })
}

#[tauri::command]
pub(crate) async fn linear_set_token(app: AppHandle, token: String) -> AppResult<LinearStatus> {
    tauri::async_runtime::spawn_blocking(move || {
        let trimmed = token.trim().to_string();
        if trimmed.is_empty() {
            delete_token(&app)?;
            return Ok(LinearStatus { connected: false });
        }
        graphql_with_token(&trimmed, VIEWER_QUERY, json!({}))?;
        write_token(&app, &trimmed)?;
        Ok(LinearStatus { connected: true })
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
pub(crate) async fn linear_list_teams(app: AppHandle) -> AppResult<Vec<LinearTeam>> {
    tauri::async_runtime::spawn_blocking(move || {
        let token = require_token(&app)?;
        let data = graphql_with_token(&token, TEAMS_QUERY, json!({}))?;
        parse_linear_teams(&data)
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
pub(crate) async fn linear_list_issues(
    app: AppHandle,
    assigned_to_me: bool,
    state: String,
    team_ids: Vec<String>,
    limit: Option<u32>,
) -> AppResult<Vec<LinearIssue>> {
    tauri::async_runtime::spawn_blocking(move || {
        let Some(token) = read_token(&app)? else {
            return Ok(Vec::new());
        };
        let limit = limit.unwrap_or(DEFAULT_LIMIT).clamp(1, 100);
        let filter = issue_filter(assigned_to_me, &state, &team_ids);
        let data = graphql_with_token(
            &token,
            ISSUES_QUERY,
            json!({ "first": limit, "filter": filter }),
        )?;
        parse_linear_issues(&data)
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
pub(crate) async fn linear_issue_details(
    app: AppHandle,
    id: String,
) -> AppResult<LinearIssueDetails> {
    tauri::async_runtime::spawn_blocking(move || {
        let token = require_token(&app)?;
        let id = id.trim();
        if id.is_empty() {
            return Err("Missing Linear issue".into());
        }
        let data = graphql_with_token(&token, ISSUE_QUERY, json!({ "id": id }))?;
        parse_linear_issue_details(&data)
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
pub(crate) async fn linear_issue_thread(
    app: AppHandle,
    id: String,
) -> AppResult<LinearIssueThread> {
    tauri::async_runtime::spawn_blocking(move || {
        let token = require_token(&app)?;
        let id = id.trim();
        if !valid_linear_id(id) {
            return Err("Missing Linear issue".into());
        }
        let data = graphql_with_token(&token, ISSUE_COMMENTS_QUERY, json!({ "id": id }))?;
        parse_linear_issue_thread(&data)
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
pub(crate) async fn linear_issue_comment(
    app: AppHandle,
    id: String,
    body: String,
    parent_id: String,
) -> AppResult<String> {
    tauri::async_runtime::spawn_blocking(move || {
        let token = require_token(&app)?;
        let id = id.trim();
        if !valid_linear_id(id) {
            return Err("Missing Linear issue".into());
        }
        let body = body.trim();
        if body.is_empty() {
            return Err("Comment cannot be empty".into());
        }
        let parent = parent_id.trim();
        if !parent.is_empty() && !valid_linear_id(parent) {
            return Err("Invalid Linear comment".into());
        }
        let mut input = serde_json::Map::new();
        input.insert("issueId".into(), json!(id));
        input.insert("body".into(), json!(body));
        if !parent.is_empty() {
            input.insert("parentId".into(), json!(parent));
        }
        let data = graphql_with_token(
            &token,
            COMMENT_CREATE_MUTATION,
            json!({ "input": Value::Object(input) }),
        )?;
        parse_linear_comment_create(&data)
    })
    .await
    .map_err(|error| error.to_string())?
}
