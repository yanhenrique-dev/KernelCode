//! HTTP transport for Linear: authorization, one GraphQL exchange, HTTP errors.

use serde_json::{json, Value};

use crate::error::AppResult;
use crate::work_item_http::{self, Errors as HttpErrors};

use super::graphql::{graphql_error_message, parse_graphql_data};

const LINEAR_API: &str = "https://api.linear.app/graphql";

pub(super) fn linear_authorization(token: &str) -> String {
    let trimmed = token.trim();
    trimmed
        .strip_prefix("Bearer ")
        .or_else(|| trimmed.strip_prefix("bearer "))
        .unwrap_or(trimmed)
        .trim()
        .to_string()
}

pub(super) fn graphql_with_token(token: &str, query: &str, variables: Value) -> AppResult<Value> {
    let authorization = linear_authorization(token);
    let agent = work_item_http::agent(true);
    let payload = serde_json::to_string(&json!({ "query": query, "variables": variables }))
        .map_err(|error| error.to_string())?;
    let result = agent
        .post(LINEAR_API)
        .set("Authorization", &authorization)
        .set("Content-Type", "application/json")
        .send_string(&payload);
    let (bytes, _) = work_item_http::read_bytes(
        result,
        &HttpErrors {
            auth: "Linear API key is invalid",
            auth_statuses: &[401, 403],
            auth_in_response: true,
            not_found: None,
            unreachable: "Could not reach Linear",
            unreadable: "Linear returned an unreadable response",
            invalid_json: "Linear returned invalid JSON",
            next_page_header: None,
            continuation_header: None,
        },
        None,
        linear_http_error,
    )?;
    let body = String::from_utf8(bytes).map_err(|_| "Linear returned an unreadable response")?;
    parse_graphql_data(&body)
}

fn linear_http_error(status: u16, body: &str) -> String {
    graphql_error_message(body).unwrap_or_else(|| format!("Linear request failed ({status})"))
}
