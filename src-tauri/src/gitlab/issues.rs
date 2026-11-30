//! GitLab work-item endpoints and response parsers.
//!
//! Issues and merge requests share the `/issues` and `/merge_requests`
//! resources; the `kind` string selects between them and is preserved in every
//! parsed item because the frontend routes on it.

use serde_json::Value;

use crate::error::AppResult;

use super::http::{gitlab_get, gitlab_post_form};
use super::model::{
    string_field, GitlabAssignee, GitlabConfig, GitlabLabel, GitlabWorkItem, GitlabWorkItemComment,
    GitlabWorkItemDetails, GitlabWorkItemThread,
};
use super::remote::{
    encode_path_component, item_path, note_url, resource_for_kind, valid_project_path,
    validate_item, validate_kind,
};

pub(super) fn gitlab_list_work_items_for(
    config: &GitlabConfig,
    repo: &str,
    kind: &str,
    assigned_to_me: bool,
    state: &str,
    limit: u32,
) -> AppResult<Vec<GitlabWorkItem>> {
    validate_kind(kind)?;
    let resource = resource_for_kind(kind);
    let state = if state.trim().eq_ignore_ascii_case("all") {
        "all"
    } else {
        "opened"
    };
    let limit = limit.clamp(1, 100);
    let assigned = if assigned_to_me {
        "&scope=assigned_to_me"
    } else {
        "&scope=all"
    };
    let path = format!(
        "/projects/{}/{resource}?state={state}&order_by=updated_at&sort=desc&per_page={limit}&with_labels_details=true{assigned}",
        encode_path_component(repo)
    );
    let response = gitlab_get(config, &path)?;
    parse_work_items(&response.value, kind, repo)
}

pub(super) fn gitlab_list_todos_for(
    config: &GitlabConfig,
    kind: &str,
    limit: u32,
) -> AppResult<Vec<GitlabWorkItem>> {
    validate_kind(kind)?;
    let target_type = if kind == "pr" {
        "MergeRequest"
    } else {
        "Issue"
    };
    let limit = limit.clamp(1, 100);
    let path = format!("/todos?state=pending&type={target_type}&per_page={limit}");
    let response = gitlab_get(config, &path)?;
    parse_todos(&response.value, kind)
}

pub(super) fn gitlab_work_item_details_for(
    config: &GitlabConfig,
    repo: &str,
    kind: &str,
    number: i64,
) -> AppResult<GitlabWorkItemDetails> {
    validate_item(kind, number)?;
    let path = item_path(repo, kind, number);
    let response = gitlab_get(config, &path)?;
    parse_work_item_details(&response.value, kind)
}

pub(super) fn gitlab_work_item_thread_for(
    config: &GitlabConfig,
    repo: &str,
    kind: &str,
    number: i64,
) -> AppResult<GitlabWorkItemThread> {
    validate_item(kind, number)?;
    let path = format!(
        "{}/notes?order_by=created_at&sort=desc&per_page=100",
        item_path(repo, kind, number)
    );
    let response = gitlab_get(config, &path)?;
    parse_work_item_thread(
        &response.value,
        &config.url,
        repo,
        kind,
        number,
        response.has_next_page,
    )
}

pub(super) fn gitlab_work_item_comment_for(
    config: &GitlabConfig,
    repo: &str,
    kind: &str,
    number: i64,
    body: &str,
) -> AppResult<String> {
    validate_item(kind, number)?;
    let body = body.trim();
    if body.is_empty() {
        return Err("Comment cannot be empty".into());
    }
    let path = format!("{}/notes", item_path(repo, kind, number));
    let response = gitlab_post_form(config, &path, &[("body", body)])?;
    let id = response
        .value
        .get("id")
        .and_then(Value::as_i64)
        .ok_or_else(|| "GitLab did not return a comment".to_string())?;
    Ok(note_url(&config.url, repo, kind, number, id))
}

pub(super) fn parse_work_items(
    value: &Value,
    kind: &str,
    repo: &str,
) -> AppResult<Vec<GitlabWorkItem>> {
    let rows = value
        .as_array()
        .ok_or_else(|| "GitLab did not return work items".to_string())?;
    Ok(rows
        .iter()
        .filter_map(|row| parse_work_item(row, kind, repo))
        .collect())
}

pub(super) fn parse_todos(value: &Value, kind: &str) -> AppResult<Vec<GitlabWorkItem>> {
    let rows = value
        .as_array()
        .ok_or_else(|| "GitLab did not return to-do items".to_string())?;
    Ok(rows
        .iter()
        .filter_map(|row| {
            let repo = row
                .get("project")
                .and_then(|project| string_field(project, "path_with_namespace"))?;
            if !valid_project_path(&repo) {
                return None;
            }
            let target = row.get("target")?;
            let mut item = parse_work_item(target, kind, &repo)?;
            if item.url.is_empty() {
                item.url = string_field(row, "target_url").unwrap_or_default();
            }
            if item.updated_at.is_empty() {
                item.updated_at = string_field(row, "created_at").unwrap_or_default();
            }
            item.attention_reason = string_field(row, "action_name").unwrap_or_default();
            Some(item)
        })
        .collect())
}

fn parse_work_item(row: &Value, kind: &str, repo: &str) -> Option<GitlabWorkItem> {
    let number = row.get("iid").and_then(Value::as_i64)?;
    if number <= 0 {
        return None;
    }
    let title = string_field(row, "title").unwrap_or_default();
    let title_lower = title.to_ascii_lowercase();
    let draft = kind == "pr"
        && (row.get("draft").and_then(Value::as_bool).unwrap_or(false)
            || row
                .get("work_in_progress")
                .and_then(Value::as_bool)
                .unwrap_or(false)
            || title_lower.starts_with("draft:")
            || title_lower.starts_with("wip:"));
    Some(GitlabWorkItem {
        kind: kind.into(),
        number,
        title,
        url: string_field(row, "web_url").unwrap_or_default(),
        state: normalize_state(&string_field(row, "state").unwrap_or_default()),
        updated_at: string_field(row, "updated_at").unwrap_or_default(),
        labels: parse_labels(row),
        assignees: parse_assignees(row),
        draft,
        repo: repo.into(),
        attention_reason: String::new(),
    })
}

pub(super) fn parse_work_item_details(
    value: &Value,
    kind: &str,
) -> AppResult<GitlabWorkItemDetails> {
    if !value.is_object() {
        return Err("GitLab did not return that item".into());
    }
    let author = value.get("author");
    Ok(GitlabWorkItemDetails {
        body: string_field(value, "description").unwrap_or_default(),
        author: author
            .and_then(|author| string_field(author, "username"))
            .or_else(|| author.and_then(|author| string_field(author, "name")))
            .unwrap_or_default(),
        author_avatar_url: author
            .and_then(|author| string_field(author, "avatar_url"))
            .unwrap_or_default(),
        base_ref_name: if kind == "pr" {
            string_field(value, "target_branch").unwrap_or_default()
        } else {
            String::new()
        },
        head_ref_name: if kind == "pr" {
            string_field(value, "source_branch").unwrap_or_default()
        } else {
            String::new()
        },
        review_decision: String::new(),
    })
}

pub(super) fn parse_work_item_thread(
    value: &Value,
    base_url: &str,
    repo: &str,
    kind: &str,
    number: i64,
    has_next_page: bool,
) -> AppResult<GitlabWorkItemThread> {
    let rows = value
        .as_array()
        .ok_or_else(|| "GitLab did not return comments".to_string())?;
    let mut comments: Vec<GitlabWorkItemComment> = rows
        .iter()
        .filter(|row| !row.get("system").and_then(Value::as_bool).unwrap_or(false))
        .filter_map(|row| {
            let id = row.get("id").and_then(Value::as_i64)?;
            let author = row.get("author");
            Some(GitlabWorkItemComment {
                id: id.to_string(),
                kind: "comment".into(),
                author: author
                    .and_then(|author| string_field(author, "username"))
                    .or_else(|| author.and_then(|author| string_field(author, "name")))
                    .unwrap_or_default(),
                author_avatar_url: author
                    .and_then(|author| string_field(author, "avatar_url"))
                    .unwrap_or_default(),
                body: string_field(row, "body").unwrap_or_default(),
                created_at: string_field(row, "created_at").unwrap_or_default(),
                url: note_url(base_url, repo, kind, number, id),
                state: String::new(),
                path: String::new(),
                line: None,
                resolved: row
                    .get("resolved")
                    .and_then(Value::as_bool)
                    .unwrap_or(false),
                thread_id: String::new(),
                replies: Vec::new(),
            })
        })
        .collect();
    comments.reverse();
    Ok(GitlabWorkItemThread {
        comments,
        truncated: has_next_page,
        review_decision: String::new(),
        base_ref_name: String::new(),
        head_ref_name: String::new(),
    })
}

fn parse_labels(row: &Value) -> Vec<GitlabLabel> {
    row.get("labels")
        .and_then(Value::as_array)
        .map(|labels| {
            labels
                .iter()
                .filter_map(|label| {
                    if let Some(name) = label.as_str() {
                        return Some(GitlabLabel {
                            name: name.trim().to_string(),
                            color: String::new(),
                        });
                    }
                    let name = string_field(label, "name")?;
                    Some(GitlabLabel {
                        name,
                        color: string_field(label, "color")
                            .unwrap_or_default()
                            .trim_start_matches('#')
                            .to_string(),
                    })
                })
                .filter(|label| !label.name.is_empty())
                .collect()
        })
        .unwrap_or_default()
}

fn parse_assignees(row: &Value) -> Vec<GitlabAssignee> {
    let mut people: Vec<&Value> = row
        .get("assignees")
        .and_then(Value::as_array)
        .map(|people| people.iter().collect())
        .unwrap_or_default();
    if people.is_empty() {
        if let Some(assignee) = row.get("assignee").filter(|value| value.is_object()) {
            people.push(assignee);
        }
    }
    people
        .into_iter()
        .filter_map(|person| {
            let login =
                string_field(person, "username").or_else(|| string_field(person, "name"))?;
            if login.is_empty() {
                return None;
            }
            Some(GitlabAssignee {
                login,
                avatar_url: string_field(person, "avatar_url").unwrap_or_default(),
            })
        })
        .collect()
}

fn normalize_state(state: &str) -> String {
    match state.trim().to_ascii_lowercase().as_str() {
        "opened" | "reopened" => "open".into(),
        other => other.into(),
    }
}
