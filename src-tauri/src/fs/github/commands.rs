//! The fifteen Tauri commands exposed for GitHub.
//!
//! Each command keeps its original validation, request and error wording; the
//! work is delegated to the transport, parser, remote and pull-request modules.

use crate::error::{AppError, AppResult};
use crate::fs::expand_home;

use super::checks::{git_github_pr_checks_for, github_check_details_with};
use super::comments::{git_github_work_item_comment_for, git_github_work_item_thread_for};
use super::model::{
    GitHubCheckDetails, GitHubPrChecks, GitHubPrDiff, GitHubStatus, GitHubWorkItem,
    GitHubWorkItemDetails, GitHubWorkItemThread, GitPr,
};
use super::process::gh_checked;
use super::pulls::{
    git_github_pr_diff_for, git_pr_create_for, git_pr_status_for, GitPrCreateInput,
};
use super::remote::{
    git_github_repo_for, git_github_repo_permission_for, git_github_repositories_for,
    git_github_status_for,
};
use super::work_items::{
    git_github_pr_action_for, git_github_work_item_details_for, git_github_work_item_for,
    git_github_work_items_for,
};

#[tauri::command]
pub async fn git_pr_status(cwd: String) -> AppResult<Option<GitPr>> {
    tauri::async_runtime::spawn_blocking(move || {
        Ok::<_, AppError>(git_pr_status_for(&expand_home(&cwd)))
    })
    .await
    .map_err(|e| AppError::from(e.to_string()))?
}

#[tauri::command]
pub async fn git_pr_create(
    cwd: String,
    title: String,
    body: String,
    base: String,
    head: String,
) -> AppResult<String> {
    tauri::async_runtime::spawn_blocking(move || {
        git_pr_create_for(
            &expand_home(&cwd),
            &GitPrCreateInput {
                title,
                body,
                base,
                head,
            },
        )
    })
    .await
    .map_err(|e| AppError::from(e.to_string()))?
}

/// Whether the GitHub CLI is installed and has an active authenticated account.
#[tauri::command]
pub async fn git_github_status() -> AppResult<GitHubStatus> {
    tauri::async_runtime::spawn_blocking(git_github_status_for)
        .await
        .map_err(|error| AppError::from(error.to_string()))
}

/// `owner/repo` for the GitHub remote of this working copy, via `gh`.
#[tauri::command]
pub async fn git_github_repo(cwd: String) -> AppResult<String> {
    tauri::async_runtime::spawn_blocking(move || git_github_repo_for(&expand_home(&cwd)))
        .await
        .map_err(|e| AppError::from(e.to_string()))?
}

/// The GitHub remote of this working copy and, when it is a fork, its parent.
#[tauri::command]
pub async fn git_github_repositories(cwd: String) -> AppResult<Vec<String>> {
    tauri::async_runtime::spawn_blocking(move || git_github_repositories_for(&expand_home(&cwd)))
        .await
        .map_err(|e| AppError::from(e.to_string()))?
}

/// The account's permission on one repository, via `gh`.
#[tauri::command]
pub async fn git_github_repo_permission(cwd: String, repo: String) -> AppResult<String> {
    tauri::async_runtime::spawn_blocking(move || {
        git_github_repo_permission_for(&expand_home(&cwd), &repo)
    })
    .await
    .map_err(|e| AppError::from(e.to_string()))?
}

/// Open issues or pull requests for one GitHub repository, via `gh`.
#[tauri::command]
pub async fn git_github_work_items(
    cwd: String,
    repo: String,
    kind: String,
    assigned_to_me: bool,
    state: String,
    search: String,
    limit: Option<u32>,
) -> AppResult<Vec<GitHubWorkItem>> {
    tauri::async_runtime::spawn_blocking(move || {
        git_github_work_items_for(
            &expand_home(&cwd),
            &repo,
            &kind,
            assigned_to_me,
            &state,
            &search,
            limit.unwrap_or(40),
        )
    })
    .await
    .map_err(|e| AppError::from(e.to_string()))?
}

/// One issue or pull request by number, used when session navigation misses
/// the existing Inbox cache.
#[tauri::command]
pub async fn git_github_work_item(
    cwd: String,
    repo: String,
    kind: String,
    number: i64,
) -> AppResult<GitHubWorkItem> {
    tauri::async_runtime::spawn_blocking(move || {
        git_github_work_item_for(&expand_home(&cwd), &repo, &kind, number)
    })
    .await
    .map_err(|e| AppError::from(e.to_string()))?
}

/// Issue or pull request body for the inbox detail pane.
#[tauri::command]
pub async fn git_github_work_item_details(
    cwd: String,
    repo: String,
    kind: String,
    number: i64,
) -> AppResult<GitHubWorkItemDetails> {
    tauri::async_runtime::spawn_blocking(move || {
        git_github_work_item_details_for(&expand_home(&cwd), &repo, &kind, number)
    })
    .await
    .map_err(|e| AppError::from(e.to_string()))?
}

/// Conversation for the inbox detail pane: comments, reviews, and review threads.
#[tauri::command]
pub async fn git_github_work_item_thread(
    cwd: String,
    repo: String,
    kind: String,
    number: i64,
) -> AppResult<GitHubWorkItemThread> {
    tauri::async_runtime::spawn_blocking(move || {
        git_github_work_item_thread_for(&expand_home(&cwd), &repo, &kind, number)
    })
    .await
    .map_err(|e| AppError::from(e.to_string()))?
}

/// Post a conversation comment, or a reply on a review thread.
#[tauri::command]
pub async fn git_github_work_item_comment(
    cwd: String,
    repo: String,
    kind: String,
    number: i64,
    body: String,
    in_reply_to: String,
) -> AppResult<String> {
    tauri::async_runtime::spawn_blocking(move || {
        git_github_work_item_comment_for(
            &expand_home(&cwd),
            &repo,
            &kind,
            number,
            &body,
            &in_reply_to,
        )
    })
    .await
    .map_err(|e| AppError::from(e.to_string()))?
}

/// Merge or change the lifecycle state of a GitHub pull request via `gh`.
#[tauri::command]
pub async fn git_github_pr_action(
    cwd: String,
    repo: String,
    number: i64,
    action: String,
) -> AppResult<GitHubWorkItem> {
    tauri::async_runtime::spawn_blocking(move || {
        git_github_pr_action_for(&expand_home(&cwd), &repo, number, &action)
    })
    .await
    .map_err(|e| AppError::from(e.to_string()))?
}

/// Unified diff and file stats for a pull request, via `gh`.
/// When `full_context` is true, prefer a large-context `git diff` between the PR OIDs.
#[tauri::command]
pub async fn git_github_pr_diff(
    cwd: String,
    repo: String,
    number: i64,
    full_context: Option<bool>,
) -> AppResult<GitHubPrDiff> {
    let full_context = full_context.unwrap_or(false);
    tauri::async_runtime::spawn_blocking(move || {
        git_github_pr_diff_for(&expand_home(&cwd), &repo, number, full_context)
    })
    .await
    .map_err(|e| AppError::from(e.to_string()))?
}

/// CI checks for one pull request, targeted explicitly by `repo` and `number` via `gh`.
#[tauri::command]
pub async fn git_github_pr_checks(
    cwd: String,
    repo: String,
    number: i64,
) -> AppResult<GitHubPrChecks> {
    tauri::async_runtime::spawn_blocking(move || {
        git_github_pr_checks_for(&expand_home(&cwd), &repo, number)
    })
    .await
    .map_err(|e| AppError::from(e.to_string()))?
}

#[tauri::command]
pub async fn git_github_check_details(
    cwd: String,
    repo: String,
    job_id: String,
) -> AppResult<GitHubCheckDetails> {
    tauri::async_runtime::spawn_blocking(move || {
        github_check_details_with(&repo, &job_id, |endpoint| {
            gh_checked(
                &expand_home(&cwd),
                &["api", "--hostname", "github.com", endpoint],
            )
        })
    })
    .await
    .map_err(|e| AppError::from(e.to_string()))?
}
