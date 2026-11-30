//! Tauri commands and their serializable payloads.
use super::{
    expand_home, git_branches_for, git_checked, git_checkout_for, git_commit_amend_for,
    git_commit_file_diff_for, git_commit_files_for, git_commit_for, git_commit_selected_for,
    git_create_branch_for, git_diff_files_for, git_diff_index_for, git_diff_stats_for,
    git_discard_all_for, git_discard_file_for, git_file_diff_for, git_head_message_for,
    git_history_for, git_locate_file, git_push_for, git_range_context_for,
    git_selected_context_for, git_stage_contents_for, git_stage_file_for, git_staged_context_for,
    git_stash_for, git_sync_changes_for, git_unstage_file_for, remote_name_is_usable, AppError,
    AppResult, Serialize,
};

#[derive(Serialize, Clone, Debug, Default, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GitDiffStats {
    pub files: i64,
    pub additions: i64,
    pub deletions: i64,
}

/// Uncommitted line counts for the opened folder: staged + unstaged vs HEAD,
/// plus untracked (gitignore-aware) files counted as additions.
#[tauri::command]
pub async fn git_diff_stats(cwd: String) -> AppResult<GitDiffStats> {
    crate::background_work::read(move || git_diff_stats_for(&expand_home(&cwd))).await
}

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GitChangedFile {
    pub path: String,
    pub relative: String,
    pub status: String,
    pub additions: i64,
    pub deletions: i64,
    pub staged: bool,
    pub unstaged: bool,
}

#[derive(Serialize, Clone, Debug, Default, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GitDiffIndex {
    pub branch: Option<String>,
    pub head: Option<String>,
    pub files: Vec<GitChangedFile>,
    pub additions: i64,
    pub deletions: i64,
    pub remote: Option<String>,
    pub upstream: Option<String>,
    pub default_branch: Option<String>,
    pub ahead: i64,
    pub behind: i64,
    pub ahead_of_default: i64,
    pub head_pushed: bool,
}

/// Changed files in the opened folder, with per-file line counts and status.
#[tauri::command]
pub async fn git_diff_index(cwd: String) -> AppResult<GitDiffIndex> {
    crate::background_work::read(move || git_diff_index_for(&expand_home(&cwd))).await
}

/// Changed files and counts without branch/upstream synchronization metadata.
#[tauri::command]
pub async fn git_diff_files(cwd: String) -> AppResult<GitDiffIndex> {
    crate::background_work::read(move || git_diff_files_for(&expand_home(&cwd))).await
}

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GitFileDiff {
    pub path: String,
    pub relative: String,
    pub status: String,
    pub original: String,
    pub current: String,
    pub binary: bool,
    pub too_large: bool,
}

/// Contents for one changed file. Staged diffs compare HEAD to the index;
/// unstaged diffs compare the index to the working tree.
#[tauri::command]
pub async fn git_file_diff(cwd: String, relative: String, staged: bool) -> AppResult<GitFileDiff> {
    crate::background_work::read(move || git_file_diff_for(&expand_home(&cwd), &relative, staged))
        .await
        .map_err(|e| AppError::from(e.to_string()))?
}

pub(super) const GIT_HISTORY_DEFAULT: u32 = 200;
pub(super) const GIT_HISTORY_MAX: u32 = 500;

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GitHistoryRef {
    pub name: String,
    pub kind: String,
}

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GitHistoryCommit {
    pub sha: String,
    pub short_sha: String,
    pub parents: Vec<String>,
    pub author: String,
    pub timestamp: i64,
    pub subject: String,
    pub refs: Vec<GitHistoryRef>,
    pub head: bool,
}

#[derive(Serialize, Clone, Debug, Default, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GitHistory {
    pub head: Option<String>,
    pub commits: Vec<GitHistoryCommit>,
}

/// Recent commits for the Graph view: HEAD, upstream, and the default
/// branch. Newest first, with parent SHAs for the graph.
#[tauri::command]
pub async fn git_history(cwd: String, limit: Option<u32>) -> AppResult<GitHistory> {
    crate::background_work::read(move || git_history_for(&expand_home(&cwd), limit))
        .await
        .map_err(|e| AppError::from(e.to_string()))?
}

/// Files changed in one commit (first parent / root).
#[tauri::command]
pub async fn git_commit_files(cwd: String, sha: String) -> AppResult<Vec<GitChangedFile>> {
    crate::background_work::read(move || git_commit_files_for(&expand_home(&cwd), &sha))
        .await
        .map_err(|e| AppError::from(e.to_string()))?
}

/// Parent vs commit contents for one path in a historical commit.
#[tauri::command]
pub async fn git_commit_file_diff(
    cwd: String,
    sha: String,
    relative: String,
) -> AppResult<GitFileDiff> {
    crate::background_work::read(move || {
        git_commit_file_diff_for(&expand_home(&cwd), &sha, &relative)
    })
    .await
    .map_err(|e| AppError::from(e.to_string()))?
}

/// Stage a changed file (`git add`).
#[tauri::command]
pub async fn git_stage_file(cwd: String, relative: String) -> AppResult<()> {
    tauri::async_runtime::spawn_blocking(move || git_stage_file_for(&expand_home(&cwd), &relative))
        .await
        .map_err(|e| AppError::from(e.to_string()))?
}

/// Write `contents` into the index for one path, leaving the working tree alone.
#[tauri::command]
pub async fn git_stage_contents(cwd: String, relative: String, contents: String) -> AppResult<()> {
    tauri::async_runtime::spawn_blocking(move || {
        git_stage_contents_for(&expand_home(&cwd), &relative, contents.as_bytes())
    })
    .await
    .map_err(|e| AppError::from(e.to_string()))?
}

/// Unstage a file (`git restore --staged`).
#[tauri::command]
pub async fn git_unstage_file(cwd: String, relative: String) -> AppResult<()> {
    tauri::async_runtime::spawn_blocking(move || {
        git_unstage_file_for(&expand_home(&cwd), &relative)
    })
    .await
    .map_err(|e| AppError::from(e.to_string()))?
}

/// Discard uncommitted changes so the file matches HEAD (or delete if untracked).
#[tauri::command]
pub async fn git_discard_file(cwd: String, relative: String) -> AppResult<()> {
    tauri::async_runtime::spawn_blocking(move || {
        git_discard_file_for(&expand_home(&cwd), &relative)
    })
    .await
    .map_err(|e| AppError::from(e.to_string()))?
}

/// Discard every unstaged change (restore tracked files; delete untracked).
#[tauri::command]
pub async fn git_discard_all(cwd: String) -> AppResult<()> {
    tauri::async_runtime::spawn_blocking(move || git_discard_all_for(&expand_home(&cwd)))
        .await
        .map_err(|e| AppError::from(e.to_string()))?
}

/// Stage every changed file in the repo.
#[tauri::command]
pub async fn git_stage_all(cwd: String) -> AppResult<()> {
    tauri::async_runtime::spawn_blocking(move || {
        git_checked(&expand_home(&cwd), &["add", "-A", "--", "."])
    })
    .await
    .map_err(|e| AppError::from(e.to_string()))?
}

/// Unstage every staged file.
#[tauri::command]
pub async fn git_unstage_all(cwd: String) -> AppResult<()> {
    tauri::async_runtime::spawn_blocking(move || {
        git_checked(&expand_home(&cwd), &["restore", "--staged", "--", "."])
    })
    .await
    .map_err(|e| AppError::from(e.to_string()))?
}

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GitStagedContext {
    pub branch: Option<String>,
    pub summary: String,
    pub patch: String,
}

#[derive(Serialize, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GitFileLocation {
    pub root: String,
    pub relative: String,
}

/// Locate each file's own checkout, including files whose parents were deleted.
#[tauri::command]
pub async fn git_locate_files(paths: Vec<String>) -> AppResult<Vec<Option<GitFileLocation>>> {
    tauri::async_runtime::spawn_blocking(move || {
        paths
            .iter()
            .map(|path| git_locate_file(&expand_home(path)))
            .collect::<Result<Vec<_>, AppError>>()
    })
    .await
    .map_err(|e| AppError::from(e.to_string()))?
}

/// Staged diff (or unstaged vs HEAD if nothing is staged) for commit text generation.
#[tauri::command]
pub async fn git_staged_context(
    cwd: String,
    paths: Option<Vec<String>>,
) -> AppResult<GitStagedContext> {
    tauri::async_runtime::spawn_blocking(move || match paths {
        Some(paths) => git_selected_context_for(&expand_home(&cwd), &paths),
        None => git_staged_context_for(&expand_home(&cwd)),
    })
    .await
    .map_err(|e| AppError::from(e.to_string()))?
}

/// Create a commit from the current index, or rewrite HEAD with it when `amend` is set.
#[tauri::command]
pub async fn git_commit(
    cwd: String,
    message: String,
    amend: bool,
    paths: Option<Vec<String>>,
) -> AppResult<()> {
    tauri::async_runtime::spawn_blocking(move || {
        let root = expand_home(&cwd);
        if let Some(paths) = paths {
            if amend {
                return Err("Selected-file commits cannot amend HEAD".into());
            }
            git_commit_selected_for(&root, &message, &paths)
        } else if amend {
            git_commit_amend_for(&root, &message)
        } else {
            git_commit_for(&root, &message)
        }
    })
    .await
    .map_err(|e| AppError::from(e.to_string()))?
}

/// Full message (subject and body) of the commit at HEAD.
#[tauri::command]
pub async fn git_head_message(cwd: String) -> AppResult<String> {
    tauri::async_runtime::spawn_blocking(move || git_head_message_for(&expand_home(&cwd)))
        .await
        .map_err(|e| AppError::from(e.to_string()))?
}

/// Push the current branch to its upstream, or set upstream on first push.
#[tauri::command]
pub async fn git_push(cwd: String) -> AppResult<()> {
    tauri::async_runtime::spawn_blocking(move || git_push_for(&expand_home(&cwd)))
        .await
        .map_err(|e| AppError::from(e.to_string()))?
}

/// Fast-forward the current branch from its upstream.
#[tauri::command]
pub async fn git_pull(cwd: String) -> AppResult<()> {
    tauri::async_runtime::spawn_blocking(move || {
        git_checked(&expand_home(&cwd), &["pull", "--ff-only"])
    })
    .await
    .map_err(|e| AppError::from(e.to_string()))?
}

/// Pull incoming commits, then push local commits.
#[tauri::command]
pub async fn git_sync(cwd: String) -> AppResult<()> {
    tauri::async_runtime::spawn_blocking(move || git_sync_changes_for(&expand_home(&cwd)))
        .await
        .map_err(|e| AppError::from(e.to_string()))?
}

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GitRangeContext {
    pub base: String,
    pub head: String,
    pub commit_summary: String,
    pub diff_summary: String,
    pub diff_patch: String,
}

/// Commits and diff between the default branch and HEAD, for PR text generation.
#[tauri::command]
pub async fn git_range_context(cwd: String) -> AppResult<GitRangeContext> {
    tauri::async_runtime::spawn_blocking(move || git_range_context_for(&expand_home(&cwd)))
        .await
        .map_err(|e| AppError::from(e.to_string()))?
}

#[derive(Serialize, Clone, Debug, Default, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GitBranches {
    pub current: Option<String>,
    pub detached: bool,
    pub branches: Vec<GitBranchEntry>,
}

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GitBranchEntry {
    pub name: String,
    pub current: bool,
    pub remote: Option<String>,
}

/// Local branches, plus remote-only branches that can be checked out.
#[tauri::command]
pub async fn git_branches(cwd: String) -> AppResult<GitBranches> {
    tauri::async_runtime::spawn_blocking(move || git_branches_for(&expand_home(&cwd)))
        .await
        .map_err(|e| AppError::from(e.to_string()))
}

/// Switch to an existing local branch, or create a local tracking branch from a remote.
#[tauri::command]
pub async fn git_checkout(cwd: String, name: String, remote: Option<String>) -> AppResult<String> {
    // The remote is interpolated into `git checkout --track <remote>/<name>`;
    // a value beginning with `-` (or containing whitespace) would be parsed as
    // another option. Config-derived remotes are filtered in git_remote_name,
    // but this one comes straight from the frontend.
    let remote = remote
        .map(|remote| remote.trim().to_string())
        .filter(|remote| remote_name_is_usable(remote));
    tauri::async_runtime::spawn_blocking(move || {
        git_checkout_for(&expand_home(&cwd), &name, remote.as_deref())
    })
    .await
    .map_err(|e| AppError::from(e.to_string()))?
}

/// Create a branch from HEAD and switch to it.
#[tauri::command]
pub async fn git_create_branch(cwd: String, name: String) -> AppResult<String> {
    tauri::async_runtime::spawn_blocking(move || git_create_branch_for(&expand_home(&cwd), &name))
        .await
        .map_err(|e| AppError::from(e.to_string()))?
}

/// Stash tracked and untracked local changes so a checkout can proceed.
#[tauri::command]
pub async fn git_stash(cwd: String, message: Option<String>) -> AppResult<()> {
    tauri::async_runtime::spawn_blocking(move || {
        git_stash_for(&expand_home(&cwd), message.as_deref())
    })
    .await
    .map_err(|e| AppError::from(e.to_string()))?
}
