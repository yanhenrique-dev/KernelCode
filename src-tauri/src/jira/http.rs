//! HTTP transport for Jira: Basic auth, JSON get/post and error wording.

use base64::Engine as _;
use serde_json::Value;

use crate::error::AppResult;
use crate::work_item_http::{self, Errors as HttpErrors};

use super::model::JiraConfig;

pub(super) fn jira_authorization(config: &JiraConfig) -> String {
    let encoded = base64::engine::general_purpose::STANDARD.encode(format!(
        "{}:{}",
        config.email.trim(),
        config.token.trim()
    ));
    format!("Basic {encoded}")
}

pub(super) fn jira_get(config: &JiraConfig, path: &str) -> AppResult<Value> {
    let agent = work_item_http::agent(true);
    let result = agent
        .get(&format!("{}{path}", config.site))
        .set("Authorization", &jira_authorization(config))
        .set("Accept", "application/json")
        .call();
    read_jira_response(result)
}

pub(super) fn jira_post(config: &JiraConfig, path: &str, body: &Value) -> AppResult<Value> {
    let agent = work_item_http::agent(true);
    let payload = serde_json::to_string(body).map_err(|error| error.to_string())?;
    let result = agent
        .post(&format!("{}{path}", config.site))
        .set("Authorization", &jira_authorization(config))
        .set("Accept", "application/json")
        .set("Content-Type", "application/json")
        .send_string(&payload);
    read_jira_response(result)
}

fn read_jira_response(result: Result<ureq::Response, ureq::Error>) -> AppResult<Value> {
    let (value, _) = work_item_http::read_json(
        result,
        &HttpErrors {
            auth: "Jira email or API token is invalid",
            auth_statuses: &[401],
            auth_in_response: false,
            not_found: None,
            unreachable: "Could not reach Jira",
            unreadable: "Jira returned an unreadable response",
            invalid_json: "Jira returned invalid JSON",
            next_page_header: None,
            continuation_header: None,
        },
        jira_http_error,
    )?;
    Ok(value)
}

fn jira_http_error(status: u16, body: &str) -> String {
    if let Some(message) = jira_error_message(body) {
        return message;
    }
    match status {
        403 => "Jira denied access. Check the API token's permissions".into(),
        404 => "Jira could not find that issue".into(),
        _ => format!("Jira request failed ({status})"),
    }
}

pub(super) fn jira_error_message(body: &str) -> Option<String> {
    let parsed: Value = serde_json::from_str(body).ok()?;
    let from_list = parsed
        .get("errorMessages")
        .and_then(Value::as_array)
        .and_then(|messages| messages.iter().filter_map(Value::as_str).next())
        .map(str::to_string);
    let from_map = || {
        parsed
            .get("errors")
            .and_then(Value::as_object)
            .and_then(|errors| errors.values().filter_map(Value::as_str).next())
            .map(str::to_string)
    };
    from_list
        .or_else(from_map)
        .map(|message| message.trim().to_string())
        .filter(|message| !message.is_empty())
}
