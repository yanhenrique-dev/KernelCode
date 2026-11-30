//! Commit history and per-commit file views: log parsing, decorations and
//! the SHA-to-path helpers behind the Graph and diff commands.

use std::collections::{HashMap, HashSet};
use std::path::Path;

use crate::error::AppResult;

use super::commands::{GIT_HISTORY_DEFAULT, GIT_HISTORY_MAX};
use super::{
    add_name_status, add_numstat_map, git_blob, git_default_branch, git_is_work_tree,
    git_ref_exists, git_remote_name, git_run, git_stdout, path_to_js, resolve_repo_path, FileAcc,
    GitChangedFile, GitFileDiff, GitHistory, GitHistoryCommit, GitHistoryRef, MAX_TEXT_FILE_BYTES,
};

/// Tips for the Graph filter: current HEAD, its upstream, and
/// the repo default branch. Omits `refs/stash` and unmerged local branches.
pub(crate) fn git_history_tips(root: &Path) -> Vec<String> {
    let mut tips = vec!["HEAD".to_string()];
    if git_stdout(root, &["rev-parse", "--abbrev-ref", "@{upstream}"]).is_some() {
        tips.push("@{upstream}".to_string());
    }
    if let Some(remote) = git_remote_name(root) {
        if let Some(branch) = git_default_branch(root, Some(remote.as_str())) {
            let spec = format!("{remote}/{branch}");
            if git_ref_exists(root, &format!("refs/remotes/{spec}")) {
                tips.push(spec);
            }
        }
    }
    tips
}

pub(crate) fn git_history_for(root: &Path, limit: Option<u32>) -> AppResult<GitHistory> {
    if !git_is_work_tree(root) {
        return Ok(GitHistory::default());
    }
    let n = limit
        .unwrap_or(GIT_HISTORY_DEFAULT)
        .clamp(1, GIT_HISTORY_MAX);
    let count = n.to_string();
    let head = git_stdout(root, &["rev-parse", "HEAD"]);
    let remotes = git_remote_names(root);
    let tips = git_history_tips(root);
    let mut args = vec![
        "log".to_string(),
        "--topo-order".to_string(),
        "--decorate=short".to_string(),
        "--max-count".to_string(),
        count,
        "--format=%H%x00%h%x00%P%x00%an%x00%at%x00%D%x00%s%x1e".to_string(),
    ];
    args.extend(tips);
    let args_ref: Vec<&str> = args.iter().map(String::as_str).collect();
    let Some(text) = git_run(root, &args_ref) else {
        return Ok(GitHistory {
            head,
            commits: Vec::new(),
        });
    };
    Ok(GitHistory {
        commits: parse_git_history_log(&text, head.as_deref(), &remotes),
        head,
    })
}

pub(crate) fn parse_git_history_log(
    text: &str,
    head: Option<&str>,
    remotes: &[String],
) -> Vec<GitHistoryCommit> {
    let mut commits = Vec::new();
    for record in text.split('\u{1e}') {
        // Git appends a newline after every formatted record. Remove only that
        // framing; `trim()` would also eat significant spaces in the subject.
        let record = record.trim_matches(['\r', '\n']);
        if record.is_empty() {
            continue;
        }
        let mut fields = record.split('\0');
        let Some(sha) = fields.next() else { continue };
        let Some(short_sha) = fields.next() else {
            continue;
        };
        let Some(parents) = fields.next() else {
            continue;
        };
        let Some(author) = fields.next() else {
            continue;
        };
        let Some(timestamp) = fields.next() else {
            continue;
        };
        let Some(decorations) = fields.next() else {
            continue;
        };
        let subject = fields.next().unwrap_or("");
        if sha.is_empty() {
            continue;
        }
        let (is_head, refs) = parse_git_decorations(decorations, head, sha, remotes);
        commits.push(GitHistoryCommit {
            sha: sha.to_string(),
            short_sha: if short_sha.is_empty() {
                sha.chars().take(7).collect()
            } else {
                short_sha.to_string()
            },
            parents: parents.split_whitespace().map(str::to_string).collect(),
            author: author.to_string(),
            timestamp: timestamp.parse().unwrap_or(0),
            subject: subject.to_string(),
            refs,
            head: is_head,
        });
    }
    commits
}

fn history_ref(name: &str, kind: &str) -> GitHistoryRef {
    GitHistoryRef {
        name: name.to_string(),
        kind: kind.into(),
    }
}

pub(crate) fn parse_git_decorations(
    raw: &str,
    head: Option<&str>,
    sha: &str,
    remotes: &[String],
) -> (bool, Vec<GitHistoryRef>) {
    let mut is_head = head == Some(sha);
    let mut refs = Vec::new();
    for part in raw.split(',') {
        let part = part.trim();
        if part.is_empty() {
            continue;
        }
        if let Some(name) = part.strip_prefix("HEAD -> ") {
            is_head = true;
            if !name.is_empty() {
                refs.push(history_ref(name, "local"));
            }
        } else if part == "HEAD" {
            is_head = true;
        } else if let Some(tag) = part.strip_prefix("tag: ") {
            if !tag.is_empty() {
                refs.push(history_ref(tag, "tag"));
            }
        } else if part.ends_with("/HEAD") {
            continue;
        } else if remotes.iter().any(|remote| {
            part == remote
                || part
                    .strip_prefix(remote.as_str())
                    .is_some_and(|rest| rest.starts_with('/'))
        }) {
            refs.push(history_ref(part, "remote"));
        } else {
            refs.push(history_ref(part, "local"));
        }
    }
    (is_head, refs)
}

pub(crate) fn git_remote_names(root: &Path) -> Vec<String> {
    git_run(root, &["remote"])
        .unwrap_or_default()
        .lines()
        .map(str::trim)
        .filter(|name| !name.is_empty())
        .map(str::to_string)
        .collect()
}

pub(crate) fn git_peel_commit(root: &Path, spec: &str) -> AppResult<String> {
    let spec = spec.trim();
    if spec.len() < 4 || spec.len() > 40 || !spec.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err("Invalid commit".into());
    }
    let peeled = format!("{spec}^{{commit}}");
    git_stdout(root, &["rev-parse", "--verify", &peeled]).ok_or_else(|| "Unknown commit".into())
}

/// One file in a historical commit view: counts come from numstat, status from
/// name-status, and neither staging flag applies to a committed change.
fn commit_changed_file(
    root: &Path,
    relative: String,
    status: &str,
    additions: i64,
    deletions: i64,
) -> GitChangedFile {
    GitChangedFile {
        path: path_to_js(&root.join(&relative)),
        relative,
        status: status.to_string(),
        additions,
        deletions,
        staged: false,
        unstaged: false,
    }
}

pub(crate) fn git_commit_files_for(root: &Path, sha: &str) -> AppResult<Vec<GitChangedFile>> {
    if !git_is_work_tree(root) {
        return Err("Not a git repository".into());
    }
    let sha = git_peel_commit(root, sha)?;
    let mut files: HashMap<String, FileAcc> = HashMap::new();
    let mut statuses: HashMap<String, &'static str> = HashMap::new();
    if let Some(text) = git_run(
        root,
        &[
            "diff-tree",
            "-z",
            "--no-commit-id",
            "-r",
            "--root",
            "--no-renames",
            "--numstat",
            &sha,
        ],
    ) {
        add_numstat_map(&text, &mut files);
    }
    if let Some(names) = git_run(
        root,
        &[
            "diff-tree",
            "-z",
            "--no-commit-id",
            "-r",
            "--root",
            "--no-renames",
            "--name-status",
            &sha,
        ],
    ) {
        add_name_status(&names, &mut statuses);
    }
    let mut out = Vec::with_capacity(files.len().max(statuses.len()));
    let mut seen = HashSet::new();
    for (relative, acc) in files {
        seen.insert(relative.clone());
        let status = statuses.get(&relative).copied().unwrap_or("modified");
        out.push(commit_changed_file(
            root,
            relative,
            status,
            acc.additions,
            acc.deletions,
        ));
    }
    for (relative, status) in statuses {
        if seen.contains(&relative) {
            continue;
        }
        out.push(commit_changed_file(root, relative, status, 0, 0));
    }
    out.sort_by(|a, b| a.relative.cmp(&b.relative));
    Ok(out)
}

pub(crate) fn git_commit_file_diff_for(
    root: &Path,
    sha: &str,
    relative: &str,
) -> AppResult<GitFileDiff> {
    let relative = resolve_repo_path(root, relative)?;
    if !git_is_work_tree(root) {
        return Err("Not a git repository".into());
    }
    let sha = git_peel_commit(root, sha)?;
    let parent = git_stdout(root, &["rev-parse", "--verify", &format!("{sha}^")]);
    let original = match &parent {
        Some(parent) => git_blob(root, &format!("{parent}:{relative}")),
        None => None,
    };
    let current = git_blob(root, &format!("{sha}:{relative}"));
    // Presence, not content: an empty file that still exists is not "deleted",
    // and an empty file becoming non-empty is a modification, not an addition.
    let had_original = original.is_some();
    let had_current = current.is_some();
    let original_bytes = original.unwrap_or_default();
    let current_bytes = current.unwrap_or_default();
    let binary = original_bytes.contains(&0) || current_bytes.contains(&0);
    let too_large = original_bytes.len() as u64 > MAX_TEXT_FILE_BYTES
        || current_bytes.len() as u64 > MAX_TEXT_FILE_BYTES;
    let status = if !had_original && had_current {
        "added"
    } else if had_original && !had_current {
        "deleted"
    } else {
        "modified"
    };
    let (original, current) = if binary || too_large {
        (String::new(), String::new())
    } else {
        (
            String::from_utf8_lossy(&original_bytes).into_owned(),
            String::from_utf8_lossy(&current_bytes).into_owned(),
        )
    };
    Ok(GitFileDiff {
        path: path_to_js(&root.join(&relative)),
        relative,
        status: status.to_string(),
        original,
        current,
        binary,
        too_large,
    })
}
