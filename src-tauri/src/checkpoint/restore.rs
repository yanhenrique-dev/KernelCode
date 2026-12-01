//! Snapshot reads and worktree writes used by apply, undo and cleanup.

use std::path::Path;
use std::process::Command;

use crate::error::AppResult;
use crate::fs::{git_checked, resolve_repo_path};

use super::model::{FileState, Manifest, SnapshotKind};
use super::state::{
    file_mode, read_snapshot, read_snapshot_at, read_worktree, remove_worktree, set_file_mode,
    snapshot_mode, write_worktree,
};

pub(super) fn write_state(
    root: &Path,
    relative: &str,
    state: FileState,
    mode: Option<u32>,
) -> AppResult<()> {
    let relative = resolve_repo_path(root, relative)?;
    if path_contains_symlink(root, &relative) {
        return Err(format!("Cannot write through symbolic link {relative}").into());
    }
    match state {
        FileState::Contents(bytes) => {
            let path = root.join(relative);
            write_worktree(&path, &bytes)?;
            set_file_mode(&path, mode)
        }
        FileState::Missing => remove_worktree(root, &relative),
        FileState::Skipped => Err(format!("Cannot write unsupported file {relative}").into()),
    }
}

pub(super) fn stored_snapshot(
    dir: &Path,
    relative: &str,
    kind: SnapshotKind,
    after: bool,
) -> (FileState, Option<u32>) {
    let blob_root = if after {
        dir.join("after")
    } else {
        dir.join("files")
    };
    (
        read_snapshot_at(&blob_root, relative, kind),
        snapshot_mode(&blob_root, relative, kind),
    )
}

pub(super) fn worktree_snapshot(root: &Path, relative: &str) -> (FileState, Option<u32>) {
    (
        read_worktree(root, relative),
        file_mode(&root.join(relative)),
    )
}

pub(super) fn path_contains_symlink(root: &Path, relative: &str) -> bool {
    let mut current = root.to_path_buf();
    for part in relative.split('/') {
        current.push(part);
        match std::fs::symlink_metadata(&current) {
            Ok(meta) if meta.file_type().is_symlink() => return true,
            Ok(_) => {}
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => return false,
            Err(_) => return true,
        }
    }
    false
}

pub(super) fn git_head(root: &Path) -> AppResult<Vec<u8>> {
    let mut command = Command::new("git");
    let output = command
        .arg("-C")
        .arg(root)
        .args(["rev-parse", "--verify", "HEAD"])
        .env("GIT_OPTIONAL_LOCKS", "0")
        .env("GIT_TERMINAL_PROMPT", "0")
        .output()
        .map_err(|e| e.to_string())?;
    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr)
            .trim()
            .to_string()
            .into());
    }
    Ok(output.stdout)
}

pub(super) fn restore_one(
    dir: &Path,
    root: &Path,
    manifest: &Manifest,
    relative: &str,
) -> AppResult<()> {
    let relative = resolve_repo_path(root, relative)?;
    match manifest.files.get(&relative) {
        Some(SnapshotKind::Skipped) => Ok(()),
        Some(kind) => restore_snapshot(dir, root, &relative, *kind),
        None => revert_new_change(root, &relative),
    }
}

pub(super) fn restore_snapshot(
    dir: &Path,
    root: &Path,
    relative: &str,
    kind: SnapshotKind,
) -> AppResult<()> {
    match kind {
        SnapshotKind::Skipped => Ok(()),
        SnapshotKind::Missing => {
            let _ = git_checked(root, &["reset", "-q", "HEAD", "--", relative]);
            remove_worktree(root, relative)
        }
        SnapshotKind::Contents => {
            let bytes = match read_snapshot(dir, relative, kind) {
                FileState::Contents(bytes) => bytes,
                _ => return Ok(()),
            };
            write_worktree(&root.join(relative), &bytes)?;
            let _ = git_checked(root, &["reset", "-q", "HEAD", "--", relative]);
            Ok(())
        }
    }
}

pub(super) fn revert_new_change(root: &Path, relative: &str) -> AppResult<()> {
    let relative = resolve_repo_path(root, relative)?;
    if in_head(root, &relative) {
        return git_checked(
            root,
            &[
                "restore",
                "--source=HEAD",
                "--staged",
                "--worktree",
                "--",
                &relative,
            ],
        )
        .map(|_| ());
    }
    let _ = git_checked(root, &["reset", "-q", "HEAD", "--", &relative]);
    remove_worktree(root, &relative)
}

pub(super) fn in_head(root: &Path, relative: &str) -> bool {
    git_checked(root, &["cat-file", "-e", &format!("HEAD:{relative}")]).is_ok()
}
