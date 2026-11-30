//! Full-context pull request diffs over local git objects.
//!
//! The commit IDs come from `gh`, so every OID is validated before it reaches
//! a git argv or a revision expression.

use std::path::Path;

use crate::error::AppResult;
use crate::fs::git::{git_output, git_output_capped};

use super::remote::github_fetch_remote;

const PR_FULL_CONTEXT_LINES: &str = "999999";
pub(super) const MAX_PR_DIFF_BYTES: usize = 2 * 1024 * 1024;

/// Commit IDs from `gh` end up in git argv and in revision expressions like
/// `{oid}^{commit}`. Accept only hex OIDs (abbreviated or full) so a hostile
/// response cannot inject a flag such as `--upload-pack=...` into a later call.
pub(super) fn oid_is_safe(oid: &str) -> bool {
    !oid.is_empty() && oid.len() <= 64 && oid.bytes().all(|byte| byte.is_ascii_hexdigit())
}

pub(crate) fn git_diff_full_context(
    root: &Path,
    base: &str,
    head: &str,
) -> AppResult<(String, bool)> {
    ensure_git_commit(root, base)?;
    ensure_git_commit(root, head)?;
    ensure_merge_base(root, base, head)?;
    let context = format!("-U{PR_FULL_CONTEXT_LINES}");
    let three_dot = format!("{base}...{head}");
    let (bytes, truncated) = git_output_capped(
        root,
        &[
            "diff",
            "--no-color",
            "--no-ext-diff",
            "--no-textconv",
            "--src-prefix=a/",
            "--dst-prefix=b/",
            &context,
            &three_dot,
        ],
        MAX_PR_DIFF_BYTES,
        None,
    )
    .ok_or_else(|| format!("git diff failed for {base}...{head}"))?;
    if truncated {
        return Ok((String::new(), true));
    }
    Ok((String::from_utf8_lossy(&bytes).into_owned(), false))
}

fn ensure_merge_base(root: &Path, base: &str, head: &str) -> AppResult<()> {
    if merge_base_exists(root, base, head) {
        return Ok(());
    }
    if let Some(remote) = github_fetch_remote(root) {
        for deepen in ["50", "200", "800"] {
            let _ = git_output(
                root,
                &["fetch", "--no-tags", "--deepen", deepen, "--", &remote],
            );
            if merge_base_exists(root, base, head) {
                return Ok(());
            }
        }
    }
    Err(format!(
        "Cannot find a merge base for {base} and {head}. Fetch more history and try again."
    )
    .into())
}

fn merge_base_exists(root: &Path, base: &str, head: &str) -> bool {
    git_output(root, &["merge-base", base, head]).is_some()
}

pub(crate) fn ensure_git_commit(root: &Path, oid: &str) -> AppResult<()> {
    if !oid_is_safe(oid) {
        return Err("Invalid commit ID".into());
    }
    let spec = format!("{oid}^{{commit}}");
    if git_output(root, &["cat-file", "-e", &spec]).is_some() {
        return Ok(());
    }
    if let Some(remote) = github_fetch_remote(root) {
        let _ = git_output(
            root,
            &["fetch", "--no-tags", "--depth", "1", "--", &remote, oid],
        );
    }
    if git_output(root, &["cat-file", "-e", &spec]).is_some() {
        return Ok(());
    }
    Err(format!("Missing git commit {oid}. Fetch the pull request refs and try again.").into())
}
