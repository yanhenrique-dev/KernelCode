//! HTTP transport for GitLab: token auth, form posts and error wording.

use serde_json::Value;

use crate::error::AppResult;
use crate::work_item_http::{self, Errors as HttpErrors};

use super::model::GitlabConfig;

pub(super) struct GitlabResponse {
    pub(super) value: Value,
    pub(super) has_next_page: bool,
}

pub(super) fn gitlab_get(config: &GitlabConfig, path: &str) -> AppResult<GitlabResponse> {
    read_gitlab_response(gitlab_get_request(config, path).call())
}

pub(super) fn gitlab_get_request(config: &GitlabConfig, path: &str) -> ureq::Request {
    let url = format!("{}/api/v4{}", config.url.trim_end_matches('/'), path);
    let agent = work_item_http::agent(false);
    agent
        .get(&url)
        .set("PRIVATE-TOKEN", &config.token)
        .set("Accept", "application/json")
        .set("User-Agent", work_item_http::USER_AGENT)
}

pub(super) fn gitlab_post_form(
    config: &GitlabConfig,
    path: &str,
    fields: &[(&str, &str)],
) -> AppResult<GitlabResponse> {
    let url = format!("{}/api/v4{}", config.url.trim_end_matches('/'), path);
    let agent = work_item_http::agent(false);
    read_gitlab_response(
        agent
            .post(&url)
            .set("PRIVATE-TOKEN", &config.token)
            .set("Accept", "application/json")
            .set("User-Agent", work_item_http::USER_AGENT)
            .send_form(fields),
    )
}

pub(super) fn read_gitlab_response(
    result: Result<ureq::Response, ureq::Error>,
) -> AppResult<GitlabResponse> {
    let (value, fields) = work_item_http::read_json(
        result,
        &HttpErrors {
            auth: "GitLab access token is invalid or lacks permission",
            auth_statuses: &[401, 403],
            auth_in_response: false,
            not_found: None,
            unreachable: "Could not reach GitLab",
            unreadable: "GitLab returned an unreadable response",
            invalid_json: "GitLab returned invalid JSON",
            next_page_header: Some("X-Next-Page"),
            continuation_header: None,
        },
        gitlab_http_error,
    )?;
    Ok(GitlabResponse {
        value,
        has_next_page: fields.next_page,
    })
}

fn gitlab_http_error(status: u16, body: &str) -> String {
    let message = serde_json::from_str::<Value>(body).ok().and_then(|value| {
        value
            .get("message")
            .and_then(Value::as_str)
            .or_else(|| value.get("error").and_then(Value::as_str))
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .map(str::to_string)
    });
    message.unwrap_or_else(|| format!("GitLab request failed ({status})"))
}
