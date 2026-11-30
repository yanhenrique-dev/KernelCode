//! Merge-request diff loading and patch assembly.
//!
//! Modern GitLab exposes `/diffs`; older self-hosted versions only have
//! `/changes`. Only a 404 falls back, so permission and transport failures
//! still surface with their original wording.

use serde_json::Value;

use crate::error::AppResult;

use super::http::{gitlab_get, gitlab_get_request, read_gitlab_response};
use super::model::{string_field, string_field_preserve, GitlabConfig, GitlabMrDiff, GitlabMrFile};
use super::remote::{encode_path_component, item_path, validate_item};

const MAX_DIFF_BYTES: usize = 2 * 1024 * 1024;

pub(super) fn gitlab_mr_diff_for(
    config: &GitlabConfig,
    repo: &str,
    number: i64,
) -> AppResult<GitlabMrDiff> {
    validate_item("pr", number)?;
    let path = format!(
        "/projects/{}/merge_requests/{number}/diffs?per_page=100",
        encode_path_component(repo)
    );
    match gitlab_get_request(config, &path).call() {
        // Older self-hosted GitLab versions expose /changes but not /diffs.
        // Match the HTTP status so permission and transport errors still surface.
        Err(ureq::Error::Status(404, _)) => {
            let path = format!("{}/changes", item_path(repo, "pr", number));
            let response = gitlab_get(config, &path)?;
            let changes = response
                .value
                .get("changes")
                .ok_or_else(|| "GitLab did not return merge request diffs".to_string())?;
            let overflow = response
                .value
                .get("overflow")
                .and_then(Value::as_bool)
                .unwrap_or(false);
            parse_mr_diff(changes, response.has_next_page || overflow)
        }
        result => {
            let response = read_gitlab_response(result)?;
            parse_mr_diff(&response.value, response.has_next_page)
        }
    }
}

pub(super) fn parse_mr_diff(value: &Value, has_next_page: bool) -> AppResult<GitlabMrDiff> {
    let rows = value
        .as_array()
        .ok_or_else(|| "GitLab did not return merge request diffs".to_string())?;
    let mut files = Vec::new();
    let mut patch = String::new();
    let mut total_additions = 0;
    let mut total_deletions = 0;
    let mut truncated = has_next_page;

    for row in rows {
        let old_path = string_field(row, "old_path").unwrap_or_default();
        let new_path = string_field(row, "new_path").unwrap_or_else(|| old_path.clone());
        if new_path.is_empty() && old_path.is_empty() {
            continue;
        }
        let diff = string_field_preserve(row, "diff").unwrap_or_default();
        let (additions, deletions) = diff_counts(&diff);
        total_additions += additions;
        total_deletions += deletions;
        files.push(GitlabMrFile {
            path: if new_path.is_empty() {
                old_path.clone()
            } else {
                new_path.clone()
            },
            additions,
            deletions,
        });
        truncated |= row
            .get("too_large")
            .and_then(Value::as_bool)
            .unwrap_or(false)
            || row
                .get("collapsed")
                .and_then(Value::as_bool)
                .unwrap_or(false);
        if diff.is_empty() || patch.len() >= MAX_DIFF_BYTES {
            continue;
        }
        let block = gitlab_diff_block(row, &old_path, &new_path, &diff);
        if patch.len() + block.len() > MAX_DIFF_BYTES {
            truncated = true;
            continue;
        }
        patch.push_str(&block);
    }

    Ok(GitlabMrDiff {
        additions: total_additions,
        deletions: total_deletions,
        files,
        patch,
        truncated,
    })
}

fn gitlab_diff_block(row: &Value, old_path: &str, new_path: &str, diff: &str) -> String {
    let old = if old_path.is_empty() {
        new_path
    } else {
        old_path
    };
    let new = if new_path.is_empty() {
        old_path
    } else {
        new_path
    };
    let mut block = format!("diff --git a/{old} b/{new}\n");
    if row
        .get("new_file")
        .and_then(Value::as_bool)
        .unwrap_or(false)
    {
        block.push_str("new file mode 100644\n");
    }
    if row
        .get("deleted_file")
        .and_then(Value::as_bool)
        .unwrap_or(false)
    {
        block.push_str("deleted file mode 100644\n");
    }
    if row
        .get("renamed_file")
        .and_then(Value::as_bool)
        .unwrap_or(false)
    {
        block.push_str(&format!("rename from {old}\nrename to {new}\n"));
    }
    let old_header = if row
        .get("new_file")
        .and_then(Value::as_bool)
        .unwrap_or(false)
    {
        "/dev/null".to_string()
    } else {
        format!("a/{old}")
    };
    let new_header = if row
        .get("deleted_file")
        .and_then(Value::as_bool)
        .unwrap_or(false)
    {
        "/dev/null".to_string()
    } else {
        format!("b/{new}")
    };
    block.push_str(&format!("--- {old_header}\n+++ {new_header}\n"));
    block.push_str(diff);
    if !diff.ends_with('\n') {
        block.push('\n');
    }
    block
}

fn diff_counts(diff: &str) -> (i64, i64) {
    let mut additions = 0;
    let mut deletions = 0;
    for line in diff.lines() {
        if line.starts_with("+++") || line.starts_with("---") {
            continue;
        }
        if line.starts_with('+') {
            additions += 1;
        } else if line.starts_with('-') {
            deletions += 1;
        }
    }
    (additions, deletions)
}
