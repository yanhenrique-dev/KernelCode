//! Index mutations and the staged-change context used for commit messages.

use std::io::Write;
use std::path::Path;
use std::process::Stdio;

use crate::error::AppResult;
use crate::fs::{resolve_repo_path, MAX_TEXT_FILE_BYTES};

use super::branch::git_branch;
use super::commands::GitStagedContext;
use super::diff::git_diff_index_for;
use super::process::{git_checked, git_cmd, git_exit_code, git_run};

pub(crate) fn git_stage_file_for(root: &Path, relative: &str) -> AppResult<()> {
    let relative = resolve_repo_path(root, relative)?;
    git_checked(root, &["--literal-pathspecs", "add", "--", &relative])
}

pub(crate) fn git_stage_contents_for(
    root: &Path,
    relative: &str,
    contents: &[u8],
) -> AppResult<()> {
    let relative = resolve_repo_path(root, relative)?;
    if contents.len() as u64 > MAX_TEXT_FILE_BYTES {
        return Err("File too large".into());
    }
    let hash = git_hash_object(root, &relative, contents)?;
    let mode = git_index_mode(root, &relative).unwrap_or_else(|| "100644".into());
    git_checked(
        root,
        &[
            "update-index",
            "--add",
            "--cacheinfo",
            &mode,
            &hash,
            &relative,
        ],
    )
}

pub(crate) fn git_index_mode(root: &Path, relative: &str) -> Option<String> {
    let out = git_run(root, &["ls-files", "--stage", "--", relative])?;
    let mode = out.lines().next()?.split_whitespace().next()?;
    if mode.len() == 6 && mode.bytes().all(|b| b.is_ascii_digit()) {
        Some(mode.to_string())
    } else {
        None
    }
}

pub(crate) fn git_hash_object(root: &Path, relative: &str, contents: &[u8]) -> AppResult<String> {
    let mut child = git_cmd()
        .arg("--no-pager")
        .arg("-C")
        .arg(root)
        .args(["hash-object", "-w", "--path", relative, "--stdin"])
        .env("GIT_OPTIONAL_LOCKS", "0")
        .env("GIT_TERMINAL_PROMPT", "0")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| e.to_string())?;
    let mut stdin = child
        .stdin
        .take()
        .ok_or_else(|| "hash-object stdin".to_string())?;
    stdin.write_all(contents).map_err(|e| e.to_string())?;
    drop(stdin);
    let output = child.wait_with_output().map_err(|e| e.to_string())?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        let stdout = String::from_utf8_lossy(&output.stdout);
        let msg = stderr.trim();
        if !msg.is_empty() {
            return Err(msg.to_string().into());
        }
        let msg = stdout.trim();
        if !msg.is_empty() {
            return Err(msg.to_string().into());
        }
        return Err("git hash-object failed".into());
    }
    let hash = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if hash.len() != 40 && hash.len() != 64 {
        return Err("git hash-object returned an invalid hash".into());
    }
    Ok(hash)
}

pub(crate) fn git_unstage_file_for(root: &Path, relative: &str) -> AppResult<()> {
    let relative = resolve_repo_path(root, relative)?;
    git_checked(
        root,
        &[
            "--literal-pathspecs",
            "restore",
            "--staged",
            "--",
            &relative,
        ],
    )
}

pub(crate) fn git_discard_file_for(root: &Path, relative: &str) -> AppResult<()> {
    let relative = resolve_repo_path(root, relative)?;
    let abs = root.join(&relative);
    // Only exit code 1 means "not tracked". Any other failure (git missing, not
    // a repository, corrupt index) must surface instead of being read as
    // untracked, which would delete a tracked file.
    let tracked = match git_exit_code(
        root,
        &[
            "--literal-pathspecs",
            "ls-files",
            "--error-unmatch",
            "--",
            &relative,
        ],
    )? {
        0 => true,
        1 => false,
        code => return Err(format!("git ls-files failed with exit code {code}").into()),
    };
    if !tracked {
        if abs.is_file() {
            std::fs::remove_file(&abs).map_err(|e| e.to_string())?;
        } else if abs.exists() {
            git_checked(
                root,
                &["--literal-pathspecs", "clean", "-fd", "--", &relative],
            )?;
        }
        return Ok(());
    }
    git_checked(
        root,
        &[
            "--literal-pathspecs",
            "restore",
            "--worktree",
            "--",
            &relative,
        ],
    )
}

pub(crate) fn git_discard_all_for(root: &Path) -> AppResult<()> {
    let files: Vec<String> = git_diff_index_for(root)
        .files
        .into_iter()
        .filter(|file| file.unstaged)
        .map(|file| file.relative)
        .collect();
    for relative in files {
        git_discard_file_for(root, &relative)?;
    }
    Ok(())
}

pub(crate) fn git_staged_context_for(root: &Path) -> AppResult<GitStagedContext> {
    let mut summary = git_run(root, &["diff", "--cached", "--stat", "--", "."]).unwrap_or_default();
    let mut patch = git_run(
        root,
        &[
            "diff",
            "--cached",
            "--no-ext-diff",
            "--no-textconv",
            "--",
            ".",
        ],
    )
    .unwrap_or_default();

    if summary.trim().is_empty() && patch.trim().is_empty() {
        summary = git_run(root, &["diff", "HEAD", "--stat", "--", "."]).unwrap_or_default();
        patch = git_run(
            root,
            &["diff", "HEAD", "--no-ext-diff", "--no-textconv", "--", "."],
        )
        .unwrap_or_default();
        if let Some(untracked) = git_run(root, &["ls-files", "--others", "--exclude-standard"]) {
            let names = untracked.trim();
            if !names.is_empty() {
                if !summary.trim().is_empty() {
                    summary.push('\n');
                }
                summary.push_str("Untracked files:\n");
                summary.push_str(names);
            }
        }
    }

    if summary.trim().is_empty() && patch.trim().is_empty() {
        return Err("No changes to summarize".into());
    }

    Ok(GitStagedContext {
        branch: git_branch(root),
        summary,
        patch,
    })
}
