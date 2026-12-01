//! Git plumbing for turn snapshots: command construction, durable object
//! capture and object-id validation.

use std::path::{Path, PathBuf};
use std::process::Command;

use crate::error::AppResult;

pub(super) fn current_head(root: &Path) -> Option<String> {
    run_git(root, &["rev-parse", "--verify", "HEAD"])
        .ok()
        .map(|bytes| String::from_utf8_lossy(&bytes).trim().to_string())
}

fn git_command(root: &Path, args: &[&str]) -> Command {
    let mut command = Command::new("git");
    // Same reason as fs::git_cmd: stderr fragments are matched in English.
    command.env("LC_ALL", "C");
    command
        .args(["--no-pager", "-C"])
        .arg(root)
        .args(["-c", "core.fsmonitor=false"])
        .args(args)
        .env("GIT_OPTIONAL_LOCKS", "0")
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("GIT_LITERAL_PATHSPECS", "1")
        .env("PATH", crate::harness::gui_search_path());
    for name in [
        "GIT_DIR",
        "GIT_WORK_TREE",
        "GIT_COMMON_DIR",
        "GIT_INDEX_FILE",
    ] {
        command.env_remove(name);
    }
    command
}

fn checked_output(command: &mut Command) -> AppResult<Vec<u8>> {
    let output = command.output().map_err(|e| e.to_string())?;
    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr)
            .trim()
            .to_string()
            .into());
    }
    Ok(output.stdout)
}

pub(super) fn run_git(root: &Path, args: &[&str]) -> AppResult<Vec<u8>> {
    checked_output(&mut git_command(root, args))
}

struct PrivateIndex(PathBuf);
impl Drop for PrivateIndex {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.0);
        let _ = std::fs::remove_file(self.0.with_extension("lock"));
    }
}

pub(super) fn capture_workspace(root: &Path, reference: &str) -> AppResult<String> {
    if run_git(root, &["config", "--bool", "core.sparseCheckout"])
        .ok()
        .is_some_and(|bytes| bytes.starts_with(b"true"))
    {
        return Err("Workspace checkpoints are unavailable for sparse checkouts".into());
    }
    let index = PrivateIndex(
        std::env::temp_dir().join(format!("kernelcode-checkpoint-{}", uuid::Uuid::new_v4())),
    );
    let run = |args: &[&str]| {
        checked_output(
            git_command(root, args)
                .env("GIT_INDEX_FILE", &index.0)
                .env("GIT_AUTHOR_NAME", "KernelCode")
                .env("GIT_AUTHOR_EMAIL", "checkpoint@kernelcode.local")
                .env("GIT_COMMITTER_NAME", "KernelCode")
                .env("GIT_COMMITTER_EMAIL", "checkpoint@kernelcode.local"),
        )
    };
    if run_git(root, &["rev-parse", "--verify", "HEAD"]).is_ok() {
        run(&["read-tree", "HEAD"])?;
    } else {
        run(&["read-tree", "--empty"])?;
    }
    let durable = [
        "-c",
        "core.fsync=objects,reference",
        // Git before 2.36 ignores this and falls back to fsync, which is only
        // slower; the checkpoint stays correct either way.
        "-c",
        "core.fsyncMethod=batch",
    ];
    let run_durable = |args: &[&str]| run(&[durable.as_slice(), args].concat());
    run_durable(&["add", "-A", "--", "."])?;
    let tree = String::from_utf8(run_durable(&["write-tree"])?).map_err(|e| e.to_string())?;
    let commit = String::from_utf8(run_durable(&[
        "commit-tree",
        tree.trim(),
        "-m",
        "KernelCode workspace checkpoint",
    ])?)
    .map_err(|e| e.to_string())?;
    run_durable(&["update-ref", reference, commit.trim()])?;
    Ok(commit.trim().to_string())
}

/// Whether a stored snapshot commit can still be read from this repository.
///
/// Checkpoint commits are anchored by `refs/kernelcode/checkpoints/*`, but a
/// pruning `git gc`, a rewritten repository, or a session captured in another
/// clone leaves the oid in `turn-review.json` pointing at nothing. Every later
/// git command would answer `fatal: bad object <oid>`, which is neither true
/// nor actionable for the user.
pub(super) fn snapshot_exists(root: &Path, oid: &str) -> bool {
    run_git(root, &["cat-file", "-e", &format!("{oid}^{{commit}}")]).is_ok()
}

/// Ids are read back from a JSON file before being handed to Git as arguments.
/// Restrict them to hex object names so a corrupted or tampered review cannot
/// smuggle a Git option or a revision expression into those arguments.
pub(super) fn valid_oid(oid: &str) -> bool {
    !oid.is_empty() && oid.len() <= 64 && oid.bytes().all(|byte| byte.is_ascii_hexdigit())
}
