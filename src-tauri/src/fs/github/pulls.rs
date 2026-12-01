//! Pull request status, creation and diff assembly.

use std::path::Path;

use serde::Deserialize;

use crate::error::{AppError, AppResult};
use crate::fs::git::git_branch;

use super::comments::{split_github_repo, temp_markdown};
use super::diff::{git_diff_full_context, oid_is_safe, MAX_PR_DIFF_BYTES};
use super::model::{GitHubPrDiff, GitHubPrFile, GitPr};
use super::process::{gh_checked, gh_run, gh_stdout};
use super::remote::git_github_repo_for;

#[derive(Deserialize)]
pub(super) struct GitPrCreateInput {
    pub(super) title: String,
    pub(super) body: String,
    pub(super) base: String,
    pub(super) head: String,
}

pub(super) fn git_pr_status_for(root: &Path) -> Option<GitPr> {
    let branch = git_branch(root)?;
    let repo = git_github_repo_for(root).ok()?;
    let head = github_pr_head_filter(&repo, &branch)?;
    let json = gh_stdout(
        root,
        &[
            "pr",
            "list",
            "--head",
            &head,
            "--json",
            "number,title,url,state",
            "--limit",
            "20",
            "--state",
            "all",
        ],
    )?;
    parse_gh_pr_list(&json)
}

pub(crate) fn github_pr_head_filter(repo: &str, branch: &str) -> Option<String> {
    let (owner, _) = split_github_repo(repo).ok()?;
    Some(format!("{owner}:{branch}"))
}

pub(super) fn git_github_pr_diff_for(
    root: &Path,
    repo: &str,
    number: i64,
    full_context: bool,
) -> AppResult<GitHubPrDiff> {
    if number <= 0 {
        return Err("Invalid pull request number".into());
    }
    let (owner, name) = split_github_repo(repo)?;
    let repo = format!("{owner}/{name}");
    let number_arg = number.to_string();
    // The OIDs are also needed when GitHub refuses the REST diff (HTTP 406,
    // `too_large`): the fallback recomputes it from the local git objects.
    let json = gh_run(
        root,
        &[
            "pr",
            "view",
            &number_arg,
            "--repo",
            &repo,
            "--json",
            "files,additions,deletions,baseRefOid,headRefOid",
        ],
        false,
    )?;
    github_pr_diff_from_meta(
        &json,
        full_context,
        &repo,
        number,
        || gh_run(root, &["pr", "diff", &number_arg, "--repo", &repo], true),
        |base, head| git_diff_full_context(root, base, head),
    )
}

pub(crate) fn github_pr_diff_from_meta(
    json: &str,
    full_context: bool,
    repo: &str,
    number: i64,
    github_diff: impl FnOnce() -> AppResult<String>,
    local_diff: impl FnOnce(&str, &str) -> AppResult<(String, bool)>,
) -> AppResult<GitHubPrDiff> {
    let mut diff = parse_github_pr_diff_meta(json)?;
    let (patch, truncated) = if full_context {
        let (base, head) = parse_github_pr_oids(json)?;
        local_diff(&base, &head)?
    } else {
        match github_diff() {
            Ok(patch) => (patch, false),
            Err(error) if github_pr_diff_too_large(&error.to_string()) => {
                // GitHub refuses diffs over 300 files or 20k lines with an
                // unhelpful 406. Recompute the same range from the local
                // objects under the normal byte cap instead of downloading
                // the whole pull request; if the refs are missing, explain
                // the limit and point at the web UI.
                let Ok((base, head)) = parse_github_pr_oids(json) else {
                    return Err(github_pr_too_large_error(repo, number));
                };
                local_diff(&base, &head).map_err(|_| github_pr_too_large_error(repo, number))?
            }
            Err(error) => return Err(error),
        }
    };
    if truncated || patch.len() > MAX_PR_DIFF_BYTES {
        diff.truncated = true;
    } else {
        diff.patch = patch;
    }
    if diff.additions == 0 && diff.deletions == 0 {
        // Per-file counts come from `gh`'s JSON response. Summing many large
        // i64 values would panic in debug builds and wrap in release builds;
        // saturating keeps a display-only stat bounded.
        diff.additions = diff
            .files
            .iter()
            .fold(0i64, |total, file| total.saturating_add(file.additions));
        diff.deletions = diff
            .files
            .iter()
            .fold(0i64, |total, file| total.saturating_add(file.deletions));
    }
    Ok(diff)
}

/// `gh pr diff` reports the REST 406 as text on stderr. GitHub uses
/// `too_large` for both limits (300 files / 20k lines), but the wording has
/// changed over time, so accept the explicit markers and a standalone status.
fn github_pr_diff_too_large(error: &str) -> bool {
    let message = error.to_ascii_lowercase();
    message.contains("too_large")
        || message.contains("too large")
        || message.contains("diff exceeded")
        || message.contains("maximum number of files")
        || message.contains("maximum number of lines")
        || message
            .split(|character: char| !character.is_ascii_alphanumeric())
            .any(|part| part == "406")
}

fn github_pr_too_large_error(repo: &str, number: i64) -> AppError {
    format!(
        "Pull request #{number} is too large for GitHub's diff. Open \
         https://github.com/{repo}/pull/{number} on GitHub, or fetch the pull \
         request refs and retry with the full-file view (local diff capped at 2 MB)."
    )
    .into()
}

pub(crate) fn parse_github_pr_oids(json: &str) -> AppResult<(String, String)> {
    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct Row {
        base_ref_oid: String,
        head_ref_oid: String,
    }
    let row: Row = serde_json::from_str(json).map_err(|error| error.to_string())?;
    let base = row.base_ref_oid.trim();
    let head = row.head_ref_oid.trim();
    if !oid_is_safe(base) || !oid_is_safe(head) {
        return Err("Pull request returned an invalid commit ID".into());
    }
    Ok((base.to_string(), head.to_string()))
}

pub(crate) fn parse_github_pr_diff_meta(json: &str) -> AppResult<GitHubPrDiff> {
    #[derive(Deserialize)]
    struct FileRow {
        path: String,
        #[serde(default)]
        additions: i64,
        #[serde(default)]
        deletions: i64,
    }
    #[derive(Deserialize)]
    struct Row {
        #[serde(default)]
        additions: i64,
        #[serde(default)]
        deletions: i64,
        #[serde(default)]
        files: Vec<FileRow>,
    }
    let row: Row = serde_json::from_str(json).map_err(|error| error.to_string())?;
    Ok(GitHubPrDiff {
        additions: row.additions,
        deletions: row.deletions,
        files: row
            .files
            .into_iter()
            .map(|file| GitHubPrFile {
                path: file.path,
                additions: file.additions,
                deletions: file.deletions,
            })
            .collect(),
        patch: String::new(),
        truncated: false,
    })
}

pub(crate) fn parse_gh_pr_list(json: &str) -> Option<GitPr> {
    #[derive(Deserialize)]
    struct Row {
        number: i64,
        title: String,
        url: String,
        state: String,
    }
    let rows: Vec<Row> = serde_json::from_str(json).ok()?;
    let mut best: Option<GitPr> = None;
    for row in rows {
        let pr = GitPr {
            number: row.number,
            title: row.title,
            url: row.url,
            state: row.state.to_lowercase(),
        };
        if pr.state == "open" {
            return Some(pr);
        }
        if best.is_none() {
            best = Some(pr);
        }
    }
    best
}

pub(super) fn git_pr_create_for(root: &Path, input: &GitPrCreateInput) -> AppResult<String> {
    let title = input.title.trim();
    if title.is_empty() {
        return Err("Pull request title cannot be empty".into());
    }
    let temp = temp_markdown(input.body.trim(), "pr")?;
    let body_path = temp.path.to_string_lossy().into_owned();
    // `--flag=value` pins user-supplied values to the value slot: a title or
    // branch beginning with `-` could otherwise be parsed as a `gh` option.
    let title_arg = format!("--title={title}");
    let base_arg = format!("--base={}", input.base.trim());
    let head_arg = format!("--head={}", input.head.trim());
    gh_checked(
        root,
        &[
            "pr",
            "create",
            &title_arg,
            "--body-file",
            &body_path,
            &base_arg,
            &head_arg,
        ],
    )
    .and_then(|output| {
        output
            .lines()
            .rev()
            .find(|line| line.starts_with("http://") || line.starts_with("https://"))
            .map(|line| line.trim().to_string())
            .ok_or_else(|| {
                AppError::from(if output.trim().is_empty() {
                    "gh returned no pull request URL".to_string()
                } else {
                    output
                })
            })
    })
}
