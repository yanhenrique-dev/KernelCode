//! Pull-request listing, details, threads and iteration diff assembly.

use serde_json::Value;

use crate::error::AppResult;

use super::diff::{
    diff_iteration_file, next_iteration_change_page, parse_iteration_change_list, FileDiff,
    IterationChange, MAX_CHANGE_PAGES,
};
use super::http::{azure_current_user_id, azure_get, API_VERSION};
use super::model::{
    string_field, AzureDevOpsAssignee, AzureDevOpsConfig, AzureDevOpsLabel, AzureDevOpsMrDiff,
    AzureDevOpsMrFile, AzureDevOpsWorkItem, AzureDevOpsWorkItemComment, AzureDevOpsWorkItemDetails,
    AzureDevOpsWorkItemThread,
};
use super::remote::{encode_segment, split_repo, validate_item};

const MAX_DIFF_BYTES: usize = 2 * 1024 * 1024;
/// Hunks render for the first N files; the rest stay listed without hunks.
const MAX_DIFF_HUNK_FILES: usize = 40;

pub(super) fn azure_devops_mr_diff_for(
    config: &AzureDevOpsConfig,
    repo: &str,
    number: i64,
) -> AppResult<AzureDevOpsMrDiff> {
    validate_item("pr", number)?;
    let (project, repo_name) = split_repo(repo)?;
    let iterations_path = format!(
        "/{}/_apis/git/repositories/{}/pullrequests/{}/iterations?api-version={}",
        encode_segment(&project),
        encode_segment(&repo_name),
        number,
        API_VERSION
    );
    let iterations = azure_get(config, &iterations_path)?;
    // Without both commits there are no versions to diff. Returning an empty
    // success here let a reviewer approve a PR whose hunks were never fetched.
    let (iteration_id, source_sha, base_sha) = latest_iteration_commits(&iterations.value)?;
    // The endpoint answers at most $top entries and points at the rest with
    // nextSkip/nextTop. Reading one page silently dropped every file past the
    // first hundred while still reporting a complete diff.
    let mut changes: Vec<IterationChange> = Vec::new();
    let mut truncated = iterations.truncated;
    let mut skip = 0_u64;
    let mut pages = 0_usize;
    loop {
        if pages == MAX_CHANGE_PAGES {
            truncated = true;
            break;
        }
        pages += 1;
        let changes_path = format!(
            "/{}/_apis/git/repositories/{}/pullrequests/{}/iterations/{}/changes?$top=100&$skip={}&api-version={}",
            encode_segment(&project),
            encode_segment(&repo_name),
            number,
            iteration_id,
            skip,
            API_VERSION
        );
        let response = azure_get(config, &changes_path)?;
        truncated = truncated || response.truncated;
        changes.extend(parse_iteration_change_list(&response.value));
        match next_iteration_change_page(&response.value, skip) {
            Some(next) => skip = next,
            None => break,
        }
    }
    changes.sort_by(|a, b| a.path.cmp(&b.path));
    changes.dedup_by(|a, b| a.path == b.path);
    let mut files: Vec<AzureDevOpsMrFile> = changes
        .iter()
        .map(|change| AzureDevOpsMrFile {
            path: change.path.clone(),
            additions: 0,
            deletions: 0,
        })
        .collect();
    let mut patch = String::new();
    let mut additions = 0_i64;
    let mut deletions = 0_i64;
    let mut hunked = 0_usize;
    for (index, change) in changes.iter().enumerate() {
        if hunked >= MAX_DIFF_HUNK_FILES {
            truncated = true;
            break;
        }
        match diff_iteration_file(config, &project, &repo_name, change, &source_sha, &base_sha) {
            Ok(FileDiff::Ready {
                additions: file_adds,
                deletions: file_dels,
                block,
            }) => {
                hunked += 1;
                additions += file_adds;
                deletions += file_dels;
                if let Some(file) = files.get_mut(index) {
                    file.additions = file_adds;
                    file.deletions = file_dels;
                }
                if patch.len() + block.len() > MAX_DIFF_BYTES {
                    truncated = true;
                    continue;
                }
                patch.push_str(&block);
            }
            Ok(FileDiff::Unchanged) => {
                hunked += 1;
            }
            Ok(FileDiff::Skipped { too_large }) => {
                truncated = truncated || too_large;
            }
            Err(_) => {
                // A single unreadable file must not fail the whole diff, but
                // the result can no longer claim to be complete: the file
                // stays listed without hunks and the caller sees `truncated`.
                truncated = true;
            }
        }
    }
    Ok(AzureDevOpsMrDiff {
        additions,
        deletions,
        files,
        patch,
        truncated,
    })
}

pub(super) fn azure_list_prs_for(
    config: &AzureDevOpsConfig,
    project: &str,
    repo_name: &str,
    assigned_user_id: Option<&str>,
    state: &str,
    limit: u32,
) -> AppResult<Vec<AzureDevOpsWorkItem>> {
    let repo = format!("{project}/{repo_name}");
    let reviewer = assigned_user_id.map(str::trim).filter(|id| !id.is_empty());
    if state.trim().eq_ignore_ascii_case("all") {
        let mut active = azure_fetch_prs(
            config,
            project,
            repo_name,
            &repo,
            "active",
            limit * 2,
            reviewer,
        )?;
        let mut completed = azure_fetch_prs(
            config,
            project,
            repo_name,
            &repo,
            "completed",
            limit * 2,
            reviewer,
        )?;
        // Abandoned PRs surface through the "all" view too, like closed GitHub PRs.
        let mut abandoned = azure_fetch_prs(
            config,
            project,
            repo_name,
            &repo,
            "abandoned",
            limit * 2,
            reviewer,
        )?;
        let mut items = Vec::new();
        items.append(&mut active);
        items.append(&mut completed);
        items.append(&mut abandoned);
        items.sort_by(|a, b| b.updated_at.cmp(&a.updated_at));
        items.truncate(limit as usize);
        return Ok(items);
    }
    azure_fetch_prs(config, project, repo_name, &repo, "active", limit, reviewer)
}

fn azure_fetch_prs(
    config: &AzureDevOpsConfig,
    project: &str,
    repo_name: &str,
    repo: &str,
    status: &str,
    limit: u32,
    reviewer_id: Option<&str>,
) -> AppResult<Vec<AzureDevOpsWorkItem>> {
    let reviewer = reviewer_id
        .map(|id| format!("&searchCriteria.reviewerId={}", encode_segment(id)))
        .unwrap_or_default();
    let path = format!(
        "/{}/_apis/git/repositories/{}/pullrequests?searchCriteria.status={}{}&$top={}&api-version={}",
        encode_segment(project),
        encode_segment(repo_name),
        status,
        reviewer,
        limit.clamp(1, 100),
        API_VERSION
    );
    let response = azure_get(config, &path)?;
    parse_pr_list(&response.value, repo, &config.url)
}

pub(super) fn azure_list_pr_reviews_for(
    config: &AzureDevOpsConfig,
    limit: u32,
) -> AppResult<Vec<AzureDevOpsWorkItem>> {
    let user_id = azure_current_user_id(config)?;
    let path = format!(
        "/_apis/git/pullrequests?searchCriteria.status=active&searchCriteria.reviewerId={}&$top={}&api-version={}",
        encode_segment(&user_id),
        limit.clamp(1, 100),
        API_VERSION
    );
    let response = azure_get(config, &path)?;
    let rows = response
        .value
        .get("value")
        .and_then(Value::as_array)
        .ok_or_else(|| "Azure DevOps did not return pull requests".to_string())?;
    let mut items = Vec::new();
    for row in rows {
        let (project, repo_name) = pr_repo_parts(row);
        let repo = match (project, repo_name) {
            (Some(project), Some(repo_name)) => format!("{project}/{repo_name}"),
            _ => continue,
        };
        let Some(mut item) = parse_pr(row, &repo, &config.url) else {
            continue;
        };
        if item.attention_reason.is_empty() {
            item.attention_reason = "review_requested".into();
        }
        items.push(item);
    }
    Ok(items)
}

pub(super) fn parse_pr_list(
    value: &Value,
    repo: &str,
    base_url: &str,
) -> AppResult<Vec<AzureDevOpsWorkItem>> {
    let rows = value
        .get("value")
        .and_then(Value::as_array)
        .ok_or_else(|| "Azure DevOps did not return pull requests".to_string())?;
    Ok(rows
        .iter()
        .filter_map(|row| parse_pr(row, repo, base_url))
        .collect())
}

pub(super) fn parse_pr(row: &Value, repo: &str, base_url: &str) -> Option<AzureDevOpsWorkItem> {
    let number = row.get("pullRequestId").and_then(Value::as_i64)?;
    if number <= 0 {
        return None;
    }
    let status = string_field(row, "status").unwrap_or_default();
    Some(AzureDevOpsWorkItem {
        kind: "pr".into(),
        number,
        title: string_field(row, "title").unwrap_or_default(),
        // List responses often omit `_links.web` and even `remoteUrl`, so the
        // last resort builds the standard web URL from request-side data.
        url: pr_link(row)
            .or_else(|| pr_url_from_repository(row, number))
            .or_else(|| pr_url_from_parts(repo, base_url, number))
            .unwrap_or_default(),
        state: normalize_pr_state(&status),
        updated_at: string_field(row, "closedDate")
            .or_else(|| string_field(row, "creationDate"))
            .unwrap_or_default(),
        labels: parse_pr_labels(row),
        assignees: parse_pr_assignees(row),
        draft: row.get("isDraft").and_then(Value::as_bool).unwrap_or(false),
        repo: repo.into(),
        attention_reason: String::new(),
    })
}

pub(super) fn parse_pr_details(value: &Value) -> AppResult<AzureDevOpsWorkItemDetails> {
    if !value.is_object() {
        return Err("Azure DevOps did not return that pull request".into());
    }
    let creator = value.get("createdBy");
    Ok(AzureDevOpsWorkItemDetails {
        body: string_field(value, "description").unwrap_or_default(),
        author: creator
            .and_then(|user| string_field(user, "displayName"))
            .unwrap_or_default(),
        author_avatar_url: creator
            .and_then(|user| string_field(user, "imageUrl"))
            .or_else(|| {
                creator.and_then(|user| {
                    user.get("_links")
                        .and_then(|links| links.get("avatar"))
                        .and_then(|avatar| string_field(avatar, "href"))
                })
            })
            .unwrap_or_default(),
        base_ref_name: short_ref(&string_field(value, "targetRefName").unwrap_or_default()),
        head_ref_name: short_ref(&string_field(value, "sourceRefName").unwrap_or_default()),
        review_decision: String::new(),
    })
}

pub(super) fn parse_pr_thread(
    value: &Value,
    pr_url: &str,
    truncated: bool,
) -> AppResult<AzureDevOpsWorkItemThread> {
    let rows = value
        .get("value")
        .and_then(Value::as_array)
        .ok_or_else(|| "Azure DevOps did not return comments".to_string())?;
    let mut comments: Vec<AzureDevOpsWorkItemComment> = Vec::new();
    for thread in rows {
        let thread_id = thread
            .get("id")
            .and_then(Value::as_i64)
            .map(|id| id.to_string())
            .unwrap_or_default();
        let status = string_field(thread, "status").unwrap_or_default();
        let resolved = matches!(
            status.to_ascii_lowercase().as_str(),
            "fixed" | "closed" | "resolved"
        );
        let Some(thread_comments) = thread.get("comments").and_then(Value::as_array) else {
            continue;
        };
        for comment in thread_comments {
            if comment
                .get("isDeleted")
                .and_then(Value::as_bool)
                .unwrap_or(false)
            {
                continue;
            }
            let body = string_field(comment, "content").unwrap_or_default();
            if body.is_empty() {
                continue;
            }
            let author = comment.get("author");
            let comment_id = comment
                .get("id")
                .and_then(Value::as_i64)
                .map(|id| id.to_string())
                .unwrap_or_default();
            comments.push(AzureDevOpsWorkItemComment {
                id: if thread_id.is_empty() {
                    comment_id.clone()
                } else {
                    format!("{thread_id}-{comment_id}")
                },
                kind: "comment".into(),
                author: author
                    .and_then(|user| string_field(user, "displayName"))
                    .unwrap_or_default(),
                author_avatar_url: author
                    .and_then(|user| string_field(user, "imageUrl"))
                    .unwrap_or_default(),
                body,
                created_at: string_field(comment, "publishedDate")
                    .or_else(|| string_field(comment, "lastUpdatedDate"))
                    .unwrap_or_default(),
                url: pr_url.into(),
                state: String::new(),
                path: String::new(),
                line: None,
                resolved,
                thread_id: thread_id.clone(),
                replies: Vec::new(),
            });
        }
    }
    comments.sort_by(|a, b| a.created_at.cmp(&b.created_at));
    Ok(AzureDevOpsWorkItemThread {
        comments,
        truncated,
        review_decision: String::new(),
        base_ref_name: String::new(),
        head_ref_name: String::new(),
    })
}

fn parse_pr_labels(row: &Value) -> Vec<AzureDevOpsLabel> {
    row.get("labels")
        .and_then(Value::as_array)
        .map(|labels| {
            labels
                .iter()
                .filter_map(|label| {
                    let name = string_field(label, "name")?;
                    if name.is_empty() {
                        return None;
                    }
                    Some(AzureDevOpsLabel {
                        name,
                        color: String::new(),
                    })
                })
                .collect()
        })
        .unwrap_or_default()
}

fn parse_pr_assignees(row: &Value) -> Vec<AzureDevOpsAssignee> {
    let mut people: Vec<AzureDevOpsAssignee> = row
        .get("reviewers")
        .and_then(Value::as_array)
        .map(|reviewers| {
            reviewers
                .iter()
                .filter_map(|reviewer| {
                    let login = string_field(reviewer, "displayName")?;
                    if login.is_empty() {
                        return None;
                    }
                    Some(AzureDevOpsAssignee {
                        login,
                        avatar_url: string_field(reviewer, "imageUrl").unwrap_or_default(),
                    })
                })
                .collect()
        })
        .unwrap_or_default();
    let Some(creator) = row.get("createdBy") else {
        return people;
    };
    let Some(login) = string_field(creator, "displayName").filter(|name| !name.is_empty()) else {
        return people;
    };
    if !people.iter().any(|person| person.login == login) {
        people.push(AzureDevOpsAssignee {
            login,
            avatar_url: string_field(creator, "imageUrl").unwrap_or_default(),
        });
    }
    people
}

pub(super) fn normalize_pr_state(state: &str) -> String {
    match state.trim().to_ascii_lowercase().as_str() {
        "active" => "open".into(),
        "completed" => "merged".into(),
        "abandoned" => "closed".into(),
        other => other.into(),
    }
}

fn pr_link(row: &Value) -> Option<String> {
    row.get("_links")
        .and_then(|links| links.get("web"))
        .and_then(|web| string_field(web, "href"))
        .filter(|href| !href.is_empty())
}

fn pr_url_from_repository(row: &Value, number: i64) -> Option<String> {
    let remote = row
        .get("repository")
        .and_then(|repo| string_field(repo, "remoteUrl"))
        .filter(|url| !url.is_empty())?;
    Some(format!(
        "{}/pullrequest/{number}",
        remote.trim_end_matches('/')
    ))
}

fn pr_url_from_parts(repo: &str, base_url: &str, number: i64) -> Option<String> {
    let (project, repo_name) = split_repo(repo).ok()?;
    let base = base_url.trim_end_matches('/').trim();
    if base.is_empty() {
        return None;
    }
    Some(format!(
        "{base}/{}/_git/{}/pullrequest/{number}",
        project.trim(),
        repo_name.trim()
    ))
}

fn pr_repo_parts(row: &Value) -> (Option<String>, Option<String>) {
    let repository = row.get("repository");
    let project = repository
        .and_then(|repo| repo.get("project"))
        .and_then(|project| string_field(project, "name"));
    let repo_name = repository.and_then(|repo| string_field(repo, "name"));
    (project, repo_name)
}

pub(super) fn pr_web_url(
    config: &AzureDevOpsConfig,
    project: &str,
    repo: &str,
    number: i64,
) -> String {
    format!(
        "{}/{}/_git/{}/pullrequest/{}",
        config.url.trim_end_matches('/'),
        project.trim(),
        repo.trim(),
        number
    )
}

fn short_ref(value: &str) -> String {
    value
        .trim()
        .strip_prefix("refs/heads/")
        .unwrap_or(value.trim())
        .to_string()
}

pub(super) fn latest_iteration_commits(value: &Value) -> AppResult<(i64, String, String)> {
    let rows = value
        .get("value")
        .and_then(Value::as_array)
        .ok_or("Azure DevOps did not return the pull request iterations")?;
    let row = rows
        .iter()
        .filter(|row| row.get("id").and_then(Value::as_i64).unwrap_or(0) > 0)
        .max_by_key(|row| row.get("id").and_then(Value::as_i64).unwrap_or(0))
        .ok_or("Azure DevOps did not return the pull request iterations")?;
    let id = row
        .get("id")
        .and_then(Value::as_i64)
        .ok_or("Azure DevOps did not return the pull request iterations")?;
    let commit_id = |key: &str| {
        row.get(key)
            .and_then(|commit| string_field(commit, "commitId"))
            .unwrap_or_default()
    };
    let source = commit_id("sourceRefCommit");
    let base = commit_id("commonRefCommit");
    let base = if base.trim().is_empty() {
        commit_id("targetRefCommit")
    } else {
        base
    };
    if source.trim().is_empty() || base.trim().is_empty() {
        return Err(
            "Azure DevOps did not return the commits for the latest pull request iteration".into(),
        );
    }
    Ok((id, source, base))
}
