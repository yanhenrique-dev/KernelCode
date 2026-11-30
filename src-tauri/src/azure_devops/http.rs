//! Authorized Azure DevOps HTTP exchange and response handling.
//!
//! Every request uses the PAT as Basic auth, the shared work-item agent and
//! the same status/policy mapping; continuation tokens mark truncated pages.

use base64::Engine as _;
use serde_json::Value;

use crate::error::AppResult;
use crate::work_item_http::{self, Errors as HttpErrors};

use super::model::{string_field, AzureDevOpsConfig};

pub(super) const API_VERSION: &str = "7.1";
pub(super) const MAX_DIFF_FILE_BYTES: usize = 512 * 1024;
const CONNECTION_DATA_API_VERSION: &str = "7.1-preview.1";

pub(super) struct AzureResponse {
    pub(super) value: Value,
    pub(super) truncated: bool,
}

fn basic_auth(token: &str) -> String {
    let encoded = base64::engine::general_purpose::STANDARD.encode(format!(":{token}"));
    format!("Basic {encoded}")
}

pub(super) fn azure_get(config: &AzureDevOpsConfig, path: &str) -> AppResult<AzureResponse> {
    let url = format!("{}{}", config.url.trim_end_matches('/'), path);
    let agent = work_item_http::agent(false);
    read_azure_response(
        agent
            .get(&url)
            .set("Authorization", &basic_auth(&config.token))
            .set("Accept", "application/json")
            .set("User-Agent", work_item_http::USER_AGENT)
            .call(),
    )
}

pub(super) fn azure_post_json(
    config: &AzureDevOpsConfig,
    path: &str,
    body: Value,
) -> AppResult<AzureResponse> {
    let url = format!("{}{}", config.url.trim_end_matches('/'), path);
    let payload = serde_json::to_string(&body).map_err(|error| error.to_string())?;
    let agent = work_item_http::agent(false);
    read_azure_response(
        agent
            .post(&url)
            .set("Authorization", &basic_auth(&config.token))
            .set("Accept", "application/json")
            .set("Content-Type", "application/json")
            .set("User-Agent", work_item_http::USER_AGENT)
            .send_string(&payload),
    )
}

pub(super) fn azure_current_user_id(config: &AzureDevOpsConfig) -> AppResult<String> {
    // connectionData is still under preview and rejects stable api-versions.
    let response = azure_get(
        config,
        &format!("/_apis/connectionData?api-version={CONNECTION_DATA_API_VERSION}"),
    )?;
    let id = response
        .value
        .get("authenticatedUser")
        .and_then(|user| string_field(user, "id"))
        .or_else(|| {
            response
                .value
                .get("authorizedUser")
                .and_then(|user| string_field(user, "id"))
        })
        .unwrap_or_default();
    if id.trim().is_empty() {
        return Err("Azure DevOps did not return the current user".into());
    }
    Ok(id)
}

fn azure_policy() -> HttpErrors<'static> {
    HttpErrors {
        auth: "Azure DevOps personal access token is invalid or lacks permission",
        auth_statuses: &[401, 403],
        auth_in_response: false,
        not_found: Some("Azure DevOps did not find that item"),
        unreachable: "Could not reach Azure DevOps",
        unreadable: "Azure DevOps returned an unreadable response",
        invalid_json: "Azure DevOps returned invalid JSON",
        next_page_header: None,
        continuation_header: Some("x-ms-continuationtoken"),
    }
}

fn read_azure_response(result: Result<ureq::Response, ureq::Error>) -> AppResult<AzureResponse> {
    let (value, fields) = work_item_http::read_json(result, &azure_policy(), azure_http_error)?;
    Ok(AzureResponse {
        value,
        truncated: fields.continuation,
    })
}

/// Raw-bytes variant for file content, which is not necessarily UTF-8 JSON.
pub(super) fn azure_get_bytes(
    config: &AzureDevOpsConfig,
    path: &str,
) -> AppResult<(Vec<u8>, bool)> {
    let url = format!("{}{}", config.url.trim_end_matches('/'), path);
    let agent = work_item_http::agent(false);
    let (bytes, fields) = work_item_http::read_bytes(
        agent
            .get(&url)
            .set("Authorization", &basic_auth(&config.token))
            .set("Accept", "application/json")
            .set("User-Agent", work_item_http::USER_AGENT)
            .call(),
        &azure_policy(),
        // One byte past the cap is enough to flag the content as too large
        // without buffering an unbounded blob.
        Some(MAX_DIFF_FILE_BYTES),
        azure_http_error,
    )?;
    Ok((bytes, fields.continuation))
}

fn azure_http_error(status: u16, body: &str) -> String {
    let message = serde_json::from_str::<Value>(body).ok().and_then(|value| {
        value
            .get("message")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .map(str::to_string)
    });
    message.unwrap_or_else(|| format!("Azure DevOps request failed ({status})"))
}
