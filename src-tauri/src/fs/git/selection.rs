//! Selected-file validation and the temporary-index context for partial commits.

use std::io::ErrorKind;
use std::path::{Path, PathBuf};

use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::fs::path_to_js;

use super::branch::git_branch;
use super::commands::{GitFileLocation, GitStagedContext};
use super::process::{git_cmd, git_output, git_stdout};

pub(crate) fn git_locate_file(path: &Path) -> AppResult<Option<GitFileLocation>> {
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
pub(crate) fn git_selected_paths(root: &Path, paths: &[String]) -> AppResult<Vec<String>> {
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

pub(crate) struct GitSelectionIndex(PathBuf);

impl Drop for GitSelectionIndex {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

pub(crate) fn git_selected_context_for(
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
