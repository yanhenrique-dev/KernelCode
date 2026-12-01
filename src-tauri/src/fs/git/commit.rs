//! Commit creation, selected-file commits and the signing hint.

use std::path::Path;

use crate::error::{AppError, AppResult};

use super::process::{git_checked, git_stdout};
use super::selection::git_selected_paths;

pub(crate) fn git_commit_selected_for(
    root: &Path,
    message: &str,
    paths: &[String],
) -> AppResult<()> {
    if message.trim().is_empty() {
        return Err("Commit message cannot be empty".into());
    }
    let paths = git_selected_paths(root, paths)?;
    let existing: Vec<&str> = paths
        .iter()
        .filter(|path| std::fs::symlink_metadata(root.join(path)).is_ok())
        .map(String::as_str)
        .collect();
    let mut add = vec!["--literal-pathspecs", "add", "-A", "--"];
    add.extend(existing);
    if add.len() > 4 {
        git_checked(root, &add)?;
    }
    // --only takes the chosen working-tree files and preserves every other
    // staged entry. Add existing files to make new files eligible for --only;
    // already-staged deletions no longer match `git add` but do match `commit`.
    let mut args = vec![
        "--literal-pathspecs",
        "commit",
        "--only",
        "--cleanup=strip",
        "-m",
        message.trim(),
        "--",
    ];
    args.extend(paths.iter().map(String::as_str));
    git_checked(root, &args).map_err(|error| AppError::from(with_signing_hint(error.to_string())))
}

pub(crate) fn git_commit_for(root: &Path, message: &str) -> AppResult<()> {
    git_commit_args(root, message, &[])
}

pub(crate) fn git_commit_amend_for(root: &Path, message: &str) -> AppResult<()> {
    git_commit_args(root, message, &["--amend"])
}

pub(crate) fn git_commit_args(root: &Path, message: &str, extra: &[&str]) -> AppResult<()> {
    let message = message.trim();
    if message.is_empty() {
        return Err("Commit message cannot be empty".into());
    }
    let mut args = vec!["commit"];
    args.extend_from_slice(extra);
    args.extend(["--cleanup=strip", "-m", message]);
    git_checked(root, &args).map_err(|error| AppError::from(with_signing_hint(error.to_string())))
}

/// Explain why signing fails here when the same commit works in a terminal.
pub(crate) fn with_signing_hint(error: String) -> String {
    if !error.contains("failed to sign") && !error.contains("ssh-keygen") {
        return error;
    }
    format!(
        "{error}\n\nGit couldn't sign this commit. KernelCode runs git without a terminal, \
         so your signer needs a GUI passphrase prompt (e.g. pinentry-mac) or an unlocked agent."
    )
}

pub(crate) fn git_head_message_for(root: &Path) -> AppResult<String> {
    git_stdout(root, &["log", "-1", "--pretty=%B"])
        .ok_or("No commits yet")
        .map_err(AppError::from)
}
