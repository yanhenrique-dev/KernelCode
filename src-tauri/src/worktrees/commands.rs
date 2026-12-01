//! The eight worktree Tauri commands.
//!
//! Each command keeps its original validation, blocking boundary and error
//! wording; the creation, removal, journal and query helpers live in the
//! sibling modules.

use std::path::Path;

use tauri::State;

use crate::error::AppResult;
use crate::fs::{expand_home, path_to_js};
use crate::session_store::SessionStore;

use super::create::{create, rename_branch};
use super::model::{default_root, git, list, session_ids, Worktree, Worktrees};
use super::removal::{check_removal, removal_target};
use super::seeded::create_seeded;
use super::sessions::{remove_with_sessions, WorktreeRemoval};

#[tauri::command(async)]
pub fn git_worktrees(cwd: String, store: State<'_, SessionStore>) -> AppResult<Worktrees> {
    let mut worktrees = list(&expand_home(&cwd))?;
    let main = worktrees.first().ok_or("No working copies found")?;
    let default_root = path_to_js(&default_root(Path::new(&main.path)));
    {
        let conn = store.lock_conn()?;
        for tree in &mut worktrees {
            tree.session_ids = session_ids(&conn, Path::new(&tree.path))?;
        }
    }
    for tree in &mut worktrees {
        let path = Path::new(&tree.path);
        tree.missing = !path.is_dir();
        if !tree.missing {
            tree.dirty = git(path, &["status", "--porcelain", "--untracked-files=normal"])
                .ok()
                .map(|status| !status.is_empty());
            tree.unpushed = git(path, &["rev-list", "--count", "HEAD", "--not", "--remotes"])
                .ok()
                .and_then(|count| count.trim().parse().ok());
        }
    }
    Ok(Worktrees {
        worktrees,
        default_root,
    })
}

#[tauri::command(async)]
pub async fn git_worktree_create(
    cwd: String,
    branch: String,
    base: String,
    existing: bool,
) -> AppResult<Worktree> {
    tauri::async_runtime::spawn_blocking(move || {
        create(&expand_home(&cwd), &branch, &base, existing)
    })
    .await
    .map_err(|error| error.to_string())?
}

/// Create an isolated worker checkout with the lead checkout's current file
/// contents as its baseline. Reusing the deterministic branch makes a crash
/// between Git creation and run-state persistence recoverable.
#[tauri::command(async)]
pub async fn git_orchestration_worktree_create(cwd: String, branch: String) -> AppResult<Worktree> {
    tauri::async_runtime::spawn_blocking(move || create_seeded(&expand_home(&cwd), branch.trim()))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command(async)]
pub async fn git_worktree_rename_branch(
    cwd: String,
    path: String,
    branch: String,
) -> AppResult<Worktree> {
    tauri::async_runtime::spawn_blocking(move || {
        rename_branch(&expand_home(&cwd), &expand_home(&path), &branch)
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command(async)]
pub fn git_worktree_check_remove(
    cwd: String,
    path: String,
    force: bool,
    terminals: State<'_, crate::pty::PtyHost>,
) -> AppResult<()> {
    let path = expand_home(&path);
    check_removal(
        &expand_home(&cwd),
        &path,
        force,
        terminals.has_working_dir(&path),
    )
}

#[tauri::command(async)]
pub fn git_worktree_remove(
    cwd: String,
    path: String,
    force: bool,
    keep_sessions: Option<bool>,
    store: State<'_, SessionStore>,
    terminals: State<'_, crate::pty::PtyHost>,
    agents: State<'_, crate::harness::HarnessHost>,
) -> AppResult<WorktreeRemoval> {
    let path = expand_home(&path);
    let _reservation = crate::worktree_lifecycle::reserve_removal(&path)?;
    if terminals.has_working_dir(&path) || agents.has_working_dir(&path) {
        return Err("Close the terminals and agent processes using this worktree first.".into());
    }
    let conn = store.lock_conn()?;
    remove_with_sessions(
        &conn,
        &expand_home(&cwd),
        &path,
        force,
        keep_sessions.unwrap_or(false),
    )
}

#[tauri::command(async)]
pub fn git_orchestration_worktree_remove(
    cwd: String,
    path: String,
    store: State<'_, SessionStore>,
    terminals: State<'_, crate::pty::PtyHost>,
    agents: State<'_, crate::harness::HarnessHost>,
) -> AppResult<WorktreeRemoval> {
    let root = expand_home(&cwd);
    let path = expand_home(&path);
    let _reservation = crate::worktree_lifecycle::reserve_removal(&path)?;
    if terminals.has_working_dir(&path) || agents.has_working_dir(&path) {
        return Err("Close the terminals and agent processes using this worktree first.".into());
    }
    let tree = removal_target(&root, &path)?;
    let branch = tree.branch.clone();
    let conn = store.lock_conn()?;
    let removed = remove_with_sessions(&conn, &root, &path, true, true)?;
    if let Some(branch) = branch {
        if branch.starts_with("mc/orch-") {
            if let Err(error) = git(Path::new(&removed.project_cwd), &["branch", "-D", &branch]) {
                eprintln!("Orchestration worktree removed; temporary branch cleanup will need a retry: {error}");
            }
        }
    }
    Ok(removed)
}

#[tauri::command(async)]
pub async fn git_orchestration_branch_remove(cwd: String, branch: String) -> AppResult<()> {
    tauri::async_runtime::spawn_blocking(move || {
        let root = expand_home(&cwd);
        let branch = branch.trim();
        if !branch.starts_with("mc/orch-") {
            return Err("Only orchestration temporary branches can be removed here".into());
        }
        git(&root, &["check-ref-format", "--branch", branch])?;
        let branch_ref = format!("refs/heads/{branch}");
        if git(&root, &["rev-parse", "--verify", &branch_ref]).is_err() {
            return Ok(());
        }
        if list(&root)?
            .iter()
            .any(|tree| tree.branch.as_deref() == Some(branch))
        {
            return Err("The orchestration branch still has a worktree".into());
        }
        git(&root, &["branch", "-D", branch]).map(|_| ())
    })
    .await
    .map_err(|error| error.to_string())?
}
