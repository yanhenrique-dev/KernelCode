//! Git commands and the parsers behind the diff, history and sync views.

use std::collections::{HashMap, HashSet};
use std::io::{ErrorKind, Write};
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde::Serialize;

use crate::error::{AppError, AppResult};
use uuid::Uuid;

use super::{
    expand_home, file_name, git_url_repo_name, path_has_skipped_dir, path_to_js, resolve_repo_path,
    ProjectFile, MAX_PROJECT_FILES, MAX_TEXT_FILE_BYTES,
};

pub(super) const CHECK_IGNORE_SOME_MATCHED: i32 = 0;
pub(super) const CHECK_IGNORE_NONE_MATCHED: i32 = 1;

pub(super) fn git_ignored_names(dir: &Path, names: &[&str]) -> Option<HashSet<String>> {
    if names.is_empty() {
        return Some(HashSet::new());
    }
    let mut child = git_cmd()
        .arg("-C")
        .arg(dir)
        .args(["check-ignore", "--stdin", "-z"])
        .env("GIT_OPTIONAL_LOCKS", "0")
        .env("GIT_TERMINAL_PROMPT", "0")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .ok()?;

    let mut input = Vec::with_capacity(names.iter().map(|n| n.len() + 1).sum());
    for name in names {
        input.extend_from_slice(name.as_bytes());
        input.push(0);
    }
    let mut stdin = child.stdin.take()?;
    // Write on a separate thread: a large listing can fill the stdout pipe
    // while git still waits for stdin, which would deadlock a serial writer.
    let writer = std::thread::spawn(move || stdin.write_all(&input));
    let output = child.wait_with_output().ok()?;
    writer.join().ok()?.ok()?;

    if !matches!(
        output.status.code(),
        Some(CHECK_IGNORE_SOME_MATCHED | CHECK_IGNORE_NONE_MATCHED)
    ) {
        return None;
    }
    Some(
        output
            .stdout
            .split(|b| *b == 0)
            .filter(|s| !s.is_empty())
            .map(|s| String::from_utf8_lossy(s).into_owned())
            .collect(),
    )
}

/// Ceiling for one `git ls-files` listing. A 2M-file monorepo emits roughly
/// 120 MB of NUL-separated paths; past this the walk takes over, which is
/// bounded by `MAX_PROJECT_FILES` and cancellable.
pub(super) const MAX_LS_FILES_BYTES: usize = 8 * 1024 * 1024;

pub(super) fn git_ls_files(root: &Path, cancel: Option<&AtomicBool>) -> Option<Vec<ProjectFile>> {
    // Routed through the bounded reader rather than `Command::output()`: this
    // is the path a cancelled search actually takes, because a repository with
    // a git index never reaches the walk. `output()` buffers the whole listing
    // before anything can look at it, so on a large monorepo it held ~100 MB
    // and ran to completion with no way to interrupt it — the exact cost the
    // walk's cancel check was added to avoid, one function earlier.
    let (raw, truncated) = git_output_capped(
        root,
        &["ls-files", "-co", "--exclude-standard", "-z"],
        MAX_LS_FILES_BYTES,
        cancel,
    )?;
    if truncated {
        // A partial listing would silently hide files from search. Fall back to
        // the walk, which is bounded by its own budget.
        return None;
    }

    let mut files = Vec::new();
    for rel in raw.split(|b| *b == 0) {
        if cancel.is_some_and(|token| token.load(Ordering::Acquire)) {
            return Some(Vec::new());
        }
        if rel.is_empty() {
            continue;
        }
        let relative = path_to_js(Path::new(String::from_utf8_lossy(rel).as_ref()));
        if relative.ends_with('/') || path_has_skipped_dir(&relative) {
            continue;
        }
        let path = root.join(&relative);
        let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        if name == ".DS_Store" {
            continue;
        }
        files.push(ProjectFile {
            name: name.to_string(),
            path: path_to_js(&path),
            relative,
        });
        if files.len() >= MAX_PROJECT_FILES {
            break;
        }
    }
    Some(files)
}

#[derive(Debug, Clone, Default)]
pub(crate) struct GitInfo {
    pub branch: Option<String>,
    pub repo: Option<String>,
}

/// `git_info_for` costs up to three `git` subprocesses, and it sits inside
/// both `session_upsert` (which runs every time a transcript is persisted) and
/// `list_by_project` (every project switch). Caching it for a beat keeps a
/// busy session from respawning git on every keystroke-driven save; the branch
/// can lag by at most `GIT_INFO_TTL`, which only affects a label.
pub(super) const GIT_INFO_TTL: Duration = Duration::from_secs(3);

pub(super) static GIT_INFO_CACHE: Mutex<Option<HashMap<PathBuf, (Instant, GitInfo)>>> =
    Mutex::new(None);

pub(crate) fn git_info_for(root: &Path) -> GitInfo {
    if let Ok(mut guard) = GIT_INFO_CACHE.lock() {
        let cache = guard.get_or_insert_with(HashMap::new);
        cache.retain(|_, (at, _)| at.elapsed() < GIT_INFO_TTL);
        if let Some((_, info)) = cache.get(root) {
            return info.clone();
        }
    }
    let info = git_info_uncached(root);
    if let Ok(mut guard) = GIT_INFO_CACHE.lock() {
        guard
            .get_or_insert_with(HashMap::new)
            .insert(root.to_path_buf(), (Instant::now(), info.clone()));
    }
    info
}

pub(super) fn git_info_uncached(root: &Path) -> GitInfo {
    let Some(top) = git_stdout(root, &["rev-parse", "--show-toplevel"])
        .map(PathBuf::from)
        .filter(|path| path.is_dir())
    else {
        return GitInfo {
            branch: None,
            repo: file_name(root),
        };
    };
    GitInfo {
        branch: git_branch(&top),
        repo: git_origin_repo(&top).or_else(|| file_name(&top)),
    }
}

mod commands;
pub use commands::*;

mod diff;
pub(crate) use diff::*;

mod history;
pub(crate) use history::*;

pub(super) fn git_stage_file_for(root: &Path, relative: &str) -> AppResult<()> {
    let relative = resolve_repo_path(root, relative)?;
    git_checked(root, &["--literal-pathspecs", "add", "--", &relative])
}

pub(super) fn git_stage_contents_for(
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

pub(super) fn git_index_mode(root: &Path, relative: &str) -> Option<String> {
    let out = git_run(root, &["ls-files", "--stage", "--", relative])?;
    let mode = out.lines().next()?.split_whitespace().next()?;
    if mode.len() == 6 && mode.bytes().all(|b| b.is_ascii_digit()) {
        Some(mode.to_string())
    } else {
        None
    }
}

pub(super) fn git_hash_object(root: &Path, relative: &str, contents: &[u8]) -> AppResult<String> {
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

pub(super) fn git_unstage_file_for(root: &Path, relative: &str) -> AppResult<()> {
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

pub(super) fn git_discard_file_for(root: &Path, relative: &str) -> AppResult<()> {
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

pub(super) fn git_discard_all_for(root: &Path) -> AppResult<()> {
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

pub(super) fn git_staged_context_for(root: &Path) -> AppResult<GitStagedContext> {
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

pub(super) fn git_locate_file(path: &Path) -> AppResult<Option<GitFileLocation>> {
    if !path.is_absolute() || path.as_os_str().to_string_lossy().contains('\0') {
        return Err("Invalid file path".into());
    }
    let mut parent = path.parent().ok_or("Invalid file path")?;
    while !parent.is_dir() {
        parent = parent.parent().ok_or("File has no existing parent")?;
    }
    // Canonicalize parents rather than the file: deleted files still have a
    // location, and a tracked symlink belongs to the checkout holding the link.
    let directory = std::fs::canonicalize(parent).map_err(|e| e.to_string())?;
    let actual = directory.join(path.strip_prefix(parent).map_err(|e| e.to_string())?);
    let output = git_cmd()
        .args(["-C"])
        .arg(&directory)
        .args(["rev-parse", "--show-toplevel"])
        .output()
        .map_err(|e| e.to_string())?;
    if !output.status.success() {
        let error = String::from_utf8_lossy(&output.stderr);
        return if error.contains("not a git repository") {
            Ok(None)
        } else {
            Err(error.trim().into())
        };
    }
    let top = String::from_utf8(output.stdout).map_err(|e| e.to_string())?;
    let top = Path::new(top.trim_end_matches(['\r', '\n']));
    let repo = std::fs::canonicalize(top).map_err(|e| e.to_string())?;
    let relative = actual.strip_prefix(&repo).map_err(|e| e.to_string())?;
    Ok(Some(GitFileLocation {
        root: path_to_js(top),
        relative: path_to_js(relative),
    }))
}

/// A selection names literal files in exactly one checkout, never a directory
/// or a pathspec that can widen the commit to other files or repositories.
pub(super) fn git_selected_paths(root: &Path, paths: &[String]) -> AppResult<Vec<String>> {
    if paths.is_empty() {
        return Err("Select at least one file".into());
    }
    let canonical_root = std::fs::canonicalize(root).map_err(|e| e.to_string())?;
    let mut selected = Vec::new();
    for path in paths {
        let relative = path_to_js(Path::new(path));
        if relative.contains('\0')
            || Path::new(&relative).is_absolute()
            || Path::new(&relative)
                .components()
                .any(|part| !matches!(part, std::path::Component::Normal(_)))
            || relative.split('/').any(|part| {
                part.is_empty() || matches!(part, "." | "..") || part.eq_ignore_ascii_case(".git")
            })
        {
            return Err("Invalid selected file path".into());
        }
        let target = canonical_root.join(&relative);
        let exists = match std::fs::symlink_metadata(&target) {
            Ok(entry) if entry.is_dir() => {
                return Err("Select files rather than directories".into())
            }
            Ok(_) => true,
            Err(error) if error.kind() == ErrorKind::NotFound => false,
            Err(error) => return Err(error.to_string().into()),
        };
        let location = git_locate_file(&canonical_root.join(&relative))?
            .ok_or("Selected file is outside Git")?;
        if std::fs::canonicalize(&location.root).map_err(|e| e.to_string())? != canonical_root {
            return Err("Selected files must belong to this repository".into());
        }
        let tracked = git_output(
            root,
            &["--literal-pathspecs", "ls-files", "-z", "--", &relative],
        )
        .ok_or("Could not validate selected files")?;
        if tracked
            .split(|byte| *byte == 0)
            .any(|entry| !entry.is_empty() && entry != relative.as_bytes())
        {
            return Err("Select files rather than directories".into());
        }
        let head_type = git_stdout(root, &["cat-file", "-t", &format!("HEAD:{relative}")]);
        if head_type.as_deref() == Some("tree") {
            return Err("Select files rather than directories".into());
        }
        if !exists && tracked.is_empty() && head_type.as_deref() != Some("blob") {
            return Err("Selected file does not exist in this repository".into());
        }
        if !selected.contains(&relative) {
            selected.push(relative);
        }
    }
    Ok(selected)
}

pub(super) fn git_commit_selected_for(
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

pub(super) struct GitSelectionIndex(PathBuf);

impl Drop for GitSelectionIndex {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

pub(super) fn git_selected_context_for(
    root: &Path,
    paths: &[String],
) -> AppResult<GitStagedContext> {
    let paths = git_selected_paths(root, paths)?;
    let index_dir =
        std::env::temp_dir().join(format!("kernelcode-git-selection-{}", Uuid::new_v4()));
    let directory = std::fs::DirBuilder::new();
    #[cfg(unix)]
    let directory = {
        use std::os::unix::fs::DirBuilderExt;
        let mut directory = directory;
        directory.mode(0o700);
        directory
    };
    directory.create(&index_dir).map_err(|e| e.to_string())?;
    let index = GitSelectionIndex(index_dir);
    let run = |args: &[&str]| -> AppResult<String> {
        let output = git_cmd()
            .arg("--literal-pathspecs")
            .arg("-C")
            .arg(root)
            .args(args)
            .env("GIT_INDEX_FILE", index.0.join("index"))
            .env("GIT_TERMINAL_PROMPT", "0")
            .env("PATH", crate::harness::gui_search_path())
            .output()
            .map_err(|e| e.to_string())?;
        if !output.status.success() {
            return Err(String::from_utf8_lossy(&output.stderr).trim().into());
        }
        String::from_utf8(output.stdout).map_err(|e| AppError::from(e.to_string()))
    };
    if git_stdout(root, &["rev-parse", "--verify", "HEAD"]).is_some() {
        run(&["read-tree", "HEAD"])?;
    } else {
        run(&["read-tree", "--empty"])?;
    }
    let mut add = vec!["add", "-A", "--"];
    add.extend(paths.iter().map(String::as_str));
    run(&add)?;
    Ok(GitStagedContext {
        branch: git_branch(root),
        summary: run(&["diff", "--cached", "--stat", "--no-renames"])?,
        patch: run(&[
            "diff",
            "--cached",
            "--no-ext-diff",
            "--no-textconv",
            "--no-renames",
        ])?,
    })
}

pub(super) fn git_commit_for(root: &Path, message: &str) -> AppResult<()> {
    git_commit_args(root, message, &[])
}

pub(super) fn git_commit_amend_for(root: &Path, message: &str) -> AppResult<()> {
    git_commit_args(root, message, &["--amend"])
}

pub(super) fn git_commit_args(root: &Path, message: &str, extra: &[&str]) -> AppResult<()> {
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
pub(super) fn with_signing_hint(error: String) -> String {
    if !error.contains("failed to sign") && !error.contains("ssh-keygen") {
        return error;
    }
    format!(
        "{error}\n\nGit couldn't sign this commit. KernelCode runs git without a terminal, \
         so your signer needs a GUI passphrase prompt (e.g. pinentry-mac) or an unlocked agent."
    )
}

pub(super) fn git_head_message_for(root: &Path) -> AppResult<String> {
    git_stdout(root, &["log", "-1", "--pretty=%B"])
        .ok_or("No commits yet")
        .map_err(AppError::from)
}

pub(super) fn git_push_for(root: &Path) -> AppResult<()> {
    if git_has_upstream(root)? {
        return git_checked(root, &["push"]);
    }
    let remote = git_remote_name(root).ok_or_else(|| "No git remote to push to".to_string())?;
    git_checked(root, &["push", "-u", "--", &remote, "HEAD"])
}

pub(super) fn git_sync_changes_for(root: &Path) -> AppResult<()> {
    if git_has_upstream(root)? {
        git_checked(root, &["pull", "--no-edit", "--ff"])
            .map_err(|error| AppError::from(with_signing_hint(error.to_string())))?;
        return git_checked(root, &["push"]);
    }
    git_push_for(root)
}

pub(super) fn git_range_context_for(root: &Path) -> AppResult<GitRangeContext> {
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
mod process;
pub(crate) use process::*;

pub(super) fn git_branch(root: &Path) -> Option<String> {
    git_head_branch(root).or_else(|| git_stdout(root, &["rev-parse", "--short", "HEAD"]))
}

pub(super) fn git_head_branch(root: &Path) -> Option<String> {
    git_stdout(root, &["symbolic-ref", "--short", "HEAD"]).filter(|branch| branch != "HEAD")
}

pub(super) fn git_is_work_tree(root: &Path) -> bool {
    git_stdout(root, &["rev-parse", "--is-inside-work-tree"]).as_deref() == Some("true")
}

pub(super) fn git_branches_for(root: &Path) -> GitBranches {
    if !git_is_work_tree(root) {
        return GitBranches::default();
    }

    let current_branch = git_head_branch(root);
    let head_sha = git_stdout(root, &["rev-parse", "--short", "HEAD"]);
    let detached = current_branch.is_none() && head_sha.is_some();
    let current = current_branch.clone().or(head_sha);

    let mut branches = Vec::new();
    let mut local_names = HashSet::new();
    if let Some(text) = git_run(
        root,
        &[
            "for-each-ref",
            "--format=%(refname:short)\t%(HEAD)",
            "refs/heads",
        ],
    ) {
        for line in text.lines() {
            let line = line.trim();
            if line.is_empty() {
                continue;
            }
            let (name, head) = line.split_once('\t').unwrap_or((line, ""));
            if name.is_empty() {
                continue;
            }
            local_names.insert(name.to_string());
            branches.push(GitBranchEntry {
                name: name.to_string(),
                current: head.trim() == "*",
                remote: None,
            });
        }
    }

    if let Some(name) = &current_branch {
        if !local_names.contains(name) {
            local_names.insert(name.clone());
            branches.push(GitBranchEntry {
                name: name.clone(),
                current: true,
                remote: None,
            });
        }
    }

    if let Some(text) = git_run(
        root,
        &["for-each-ref", "--format=%(refname:short)", "refs/remotes"],
    ) {
        for line in text.lines() {
            let full = line.trim();
            if full.is_empty() {
                continue;
            }
            let Some((remote, name)) = full.split_once('/') else {
                continue;
            };
            if remote.is_empty() || name.is_empty() || name == "HEAD" || name.ends_with("/HEAD") {
                continue;
            }
            if local_names.contains(name) {
                continue;
            }
            branches.push(GitBranchEntry {
                name: name.to_string(),
                current: false,
                remote: Some(remote.to_string()),
            });
        }
    }

    branches.sort_by(|a, b| {
        b.current
            .cmp(&a.current)
            .then(a.remote.is_some().cmp(&b.remote.is_some()))
            .then_with(|| {
                a.name
                    .to_ascii_lowercase()
                    .cmp(&b.name.to_ascii_lowercase())
            })
            .then_with(|| a.remote.cmp(&b.remote))
    });

    GitBranches {
        current,
        detached,
        branches,
    }
}

pub(super) fn git_checkout_for(root: &Path, name: &str, remote: Option<&str>) -> AppResult<String> {
    if !git_is_work_tree(root) {
        return Err("Not a git repository".into());
    }
    let name = git_branch_name(root, name)?;
    if git_head_branch(root).as_deref() == Some(name.as_str()) {
        return Ok(name);
    }
    if let Some(remote) = remote.map(str::trim).filter(|value| !value.is_empty()) {
        // `remote` comes straight from the IPC command. Without this check a
        // value beginning with `-` becomes a `git checkout` option once it is
        // formatted into `{remote}/{name}`.
        if !remote_name_is_usable(remote) {
            return Err("Invalid remote name".into());
        }
        git_switch(root, &["checkout", "--track", &format!("{remote}/{name}")])?;
        return Ok(name);
    }
    if git_ref_exists(root, &format!("refs/heads/{name}")) {
        git_switch(root, &["checkout", &name])?;
        return Ok(name);
    }
    if let Some(remote) = git_remote_name(root) {
        let spec = format!("refs/remotes/{remote}/{name}");
        if git_ref_exists(root, &spec) {
            git_switch(root, &["checkout", "--track", &format!("{remote}/{name}")])?;
            return Ok(name);
        }
    }
    Err(format!("Branch {name} not found").into())
}

pub(super) fn git_create_branch_for(root: &Path, name: &str) -> AppResult<String> {
    if !git_is_work_tree(root) {
        return Err("Not a git repository".into());
    }
    let name = git_branch_name(root, name)?;
    if git_ref_exists(root, &format!("refs/heads/{name}"))
        || git_head_branch(root).as_deref() == Some(name.as_str())
    {
        return Err(format!("Branch {name} already exists").into());
    }
    git_switch(root, &["checkout", "-b", &name])?;
    Ok(name)
}

pub(super) fn git_stash_for(root: &Path, message: Option<&str>) -> AppResult<()> {
    if !git_is_work_tree(root) {
        return Err("Not a git repository".into());
    }
    match message.map(str::trim).filter(|value| !value.is_empty()) {
        Some(message) => git_checked(
            root,
            &["stash", "push", "--include-untracked", "-m", message],
        ),
        None => git_checked(root, &["stash", "push", "--include-untracked"]),
    }
}

pub(super) fn git_switch(root: &Path, args: &[&str]) -> AppResult<()> {
    git_checked(root, args).map_err(map_local_changes_err)
}

pub(super) fn map_local_changes_err(err: AppError) -> AppError {
    if checkout_blocked_by_changes(&err.to_string()) {
        AppError::from("Your local changes would be overwritten. Commit or stash them first.")
    } else {
        err
    }
}

pub(super) fn checkout_blocked_by_changes(err: &str) -> bool {
    let text = err.to_ascii_lowercase();
    text.contains("would be overwritten")
        || text.contains("commit your changes or stash")
        || text.contains("please move or remove them before")
}

pub(super) fn git_branch_name(root: &Path, name: &str) -> AppResult<String> {
    let name = name.trim();
    if name.is_empty() {
        return Err("Branch name cannot be empty".into());
    }
    let output = git_cmd()
        .arg("-C")
        .arg(root)
        .args(["check-ref-format", "--branch", name])
        .env("GIT_OPTIONAL_LOCKS", "0")
        .env("GIT_TERMINAL_PROMPT", "0")
        .output()
        .map_err(|e| e.to_string())?;
    if !output.status.success() {
        return Err(format!("'{name}' is not a valid branch name").into());
    }
    let normalized = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if normalized.is_empty() {
        return Err(format!("'{name}' is not a valid branch name").into());
    }
    Ok(normalized)
}

pub(super) fn git_origin_repo(root: &Path) -> Option<String> {
    git_url_repo_name(&git_stdout(root, &["remote", "get-url", "origin"])?)
}

#[derive(Default)]
pub(super) struct GitSync {
    remote: Option<String>,
    upstream: Option<String>,
    default_branch: Option<String>,
    ahead: i64,
    behind: i64,
    ahead_of_default: i64,
    head_pushed: bool,
}

pub(super) fn git_sync_for(root: &Path) -> GitSync {
    let remote = git_remote_name(root);
    let upstream = git_stdout(root, &["rev-parse", "--abbrev-ref", "@{upstream}"]);
    let default_branch = git_default_branch(root, remote.as_deref());
    let default_ref = match (&remote, &default_branch) {
        (Some(remote), Some(branch)) => Some(format!("{remote}/{branch}")),
        _ => None,
    };
    let (ahead, behind) = if upstream.is_some() {
        git_ahead_behind(root, "@{upstream}")
    } else if let Some(base) = default_ref.as_deref() {
        git_ahead_behind(root, base)
    } else {
        (0, 0)
    };
    let ahead_of_default = if let Some(base) = default_ref.as_deref() {
        git_ahead_behind(root, base).0
    } else {
        ahead
    };
    let head_pushed = git_stdout(
        root,
        &[
            "for-each-ref",
            "--count=1",
            "--contains",
            "HEAD",
            "refs/remotes",
        ],
    )
    .is_some();
    GitSync {
        remote,
        upstream,
        default_branch,
        ahead,
        behind,
        ahead_of_default,
        head_pushed,
    }
}

/// A remote name comes from the repository's own config, and git parses it as
/// an argument: a name like --upload-pack=/path/program makes git run that
/// program during the next fetch. The app opens repositories it did not create,
/// so only plain words may become a remote.
pub(super) fn remote_name_is_usable(name: &str) -> bool {
    !name.is_empty() && !name.starts_with('-') && !name.chars().any(char::is_whitespace)
}

pub(super) fn git_remote_name(root: &Path) -> Option<String> {
    let remotes = git_stdout(root, &["remote"])?;
    let mut names = remotes
        .lines()
        .map(str::trim)
        .filter(|name| remote_name_is_usable(name));
    let first = names.next()?.to_string();
    if first == "origin" || names.any(|name| name == "origin") {
        return Some("origin".into());
    }
    Some(first)
}

pub(super) fn git_default_branch(root: &Path, remote: Option<&str>) -> Option<String> {
    if let Some(remote) = remote {
        if let Some(head) = git_stdout(
            root,
            &[
                "symbolic-ref",
                "--short",
                &format!("refs/remotes/{remote}/HEAD"),
            ],
        ) {
            if let Some((_, name)) = head.split_once('/') {
                return Some(name.to_string());
            }
            return Some(head);
        }
        for name in ["main", "master"] {
            if git_ref_exists(root, &format!("refs/remotes/{remote}/{name}")) {
                return Some(name.to_string());
            }
        }
    }
    for name in ["main", "master"] {
        if git_ref_exists(root, &format!("refs/heads/{name}")) {
            return Some(name.to_string());
        }
    }
    None
}

pub(super) fn git_ref_exists(root: &Path, spec: &str) -> bool {
    git_output(root, &["show-ref", "--verify", "--quiet", spec]).is_some()
}

pub(super) fn git_ahead_behind(root: &Path, base: &str) -> (i64, i64) {
    let spec = format!("{base}...HEAD");
    let Some(text) = git_stdout(root, &["rev-list", "--left-right", "--count", &spec]) else {
        return (0, 0);
    };
    let mut parts = text.split_whitespace();
    let behind = parts
        .next()
        .and_then(|value| value.parse().ok())
        .unwrap_or(0);
    let ahead = parts
        .next()
        .and_then(|value| value.parse().ok())
        .unwrap_or(0);
    (ahead, behind)
}

#[cfg(test)]
mod tests;
