//! Removal preflight and the Git `worktree remove` operation.

use std::path::Path;

use crate::error::AppResult;
use crate::fs::git_checked;

use super::model::{git, list, same_path, Worktree};

pub(super) fn removal_target(root: &Path, path: &Path) -> AppResult<Worktree> {
    let tree = list(root)?
        .into_iter()
        .find(|tree| same_path(Path::new(&tree.path), path))
        .ok_or("This path is not a registered worktree of this repository")?;
    if tree.is_main {
        return Err("The main working copy cannot be deleted".into());
    }
    if tree.locked {
        return Err("This worktree is locked. Unlock it in Git before deleting it.".into());
    }
    if tree.branch.is_none() {
        // There is no branch retaining detached commits after removal.
        return Err("Create a branch for this detached worktree before deleting it.".into());
    }
    Ok(tree)
}

pub(super) fn check_removal(
    root: &Path,
    path: &Path,
    force: bool,
    has_terminals: bool,
) -> AppResult<()> {
    let tree = removal_target(root, path)?;
    if has_terminals {
        return Err("Close the terminals using this worktree first.".into());
    }
    // Sessions and their agents still exist during preflight. The actual
    // removal below checks them again after the session deletion lifecycle.
    if !force
        && !git(
            Path::new(&tree.path),
            &["status", "--porcelain", "--untracked-files=normal"],
        )?
        .is_empty()
    {
        return Err("This worktree has uncommitted or untracked changes.".into());
    }
    Ok(())
}

pub(super) fn remove(root: &Path, path: &Path, force: bool) -> AppResult<()> {
    let tree = removal_target(root, path)?;
    let mut args = vec!["worktree", "remove"];
    if force {
        args.push("--force");
    }
    args.extend(["--", tree.path.as_str()]);
    git_checked(root, &args).map(|_| ())
}
