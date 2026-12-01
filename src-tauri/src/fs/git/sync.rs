//! Push, pull and the range context for pull-request text.

use std::path::Path;

use crate::error::{AppError, AppResult};

use super::branch::git_branch;
use super::commands::GitRangeContext;
use super::commit::with_signing_hint;
use super::process::{git_checked, git_has_upstream, git_run};
use super::remote::{git_default_branch, git_ref_exists, git_remote_name};

pub(crate) fn git_push_for(root: &Path) -> AppResult<()> {
    if git_has_upstream(root)? {
        return git_checked(root, &["push"]);
    }
    let remote = git_remote_name(root).ok_or_else(|| "No git remote to push to".to_string())?;
    git_checked(root, &["push", "-u", "--", &remote, "HEAD"])
}

pub(crate) fn git_sync_changes_for(root: &Path) -> AppResult<()> {
    if git_has_upstream(root)? {
        git_checked(root, &["pull", "--no-edit", "--ff"])
            .map_err(|error| AppError::from(with_signing_hint(error.to_string())))?;
        return git_checked(root, &["push"]);
    }
    git_push_for(root)
}

pub(crate) fn git_range_context_for(root: &Path) -> AppResult<GitRangeContext> {
    let head = git_branch(root).ok_or_else(|| "Not on a branch".to_string())?;
    let remote = git_remote_name(root);
    let default_branch = git_default_branch(root, remote.as_deref())
        .ok_or_else(|| "Could not resolve the default branch".to_string())?;
    let base_ref = match &remote {
        Some(remote)
            if git_ref_exists(root, &format!("refs/remotes/{remote}/{default_branch}")) =>
        {
            format!("{remote}/{default_branch}")
        }
        _ => default_branch.clone(),
    };
    let spec = format!("{base_ref}...HEAD");
    let commit_summary =
        git_run(root, &["log", "--format=%s", &format!("{base_ref}..HEAD")]).unwrap_or_default();
    let diff_summary = git_run(root, &["diff", "--stat", &spec]).unwrap_or_default();
    let diff_patch =
        git_run(root, &["diff", "--no-ext-diff", "--no-textconv", &spec]).unwrap_or_default();
    if commit_summary.trim().is_empty() && diff_patch.trim().is_empty() {
        return Err("No commits to include in a pull request".into());
    }
    Ok(GitRangeContext {
        base: default_branch,
        head,
        commit_summary,
        diff_summary,
        diff_patch,
    })
}
