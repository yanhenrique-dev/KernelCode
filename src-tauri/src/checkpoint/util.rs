//! Shared validation and path helpers for checkpoints.

use std::path::{Path, PathBuf};

use crate::error::AppResult;
use crate::fs::{expand_home, resolve_repo_path};

pub(super) const MAX_SNAPSHOT_FILES: usize = 500;

pub(super) fn project_root(cwd: &str) -> AppResult<PathBuf> {
    let trimmed = cwd.trim();
    if trimmed.is_empty() || trimmed == "~" {
        return Err("cwd is required".into());
    }
    let root = expand_home(trimmed);
    if !root.is_dir() {
        return Err(format!("{}: Not a directory", root.display()).into());
    }
    Ok(root)
}

pub(super) fn same_cwd(saved: &str, cwd: &str) -> bool {
    let Ok(left) = project_root(saved) else {
        return false;
    };
    let Ok(right) = project_root(cwd) else {
        return false;
    };
    left == right
}

pub(super) fn relative_to_root(root: &Path, path: &str) -> AppResult<String> {
    let trimmed = path.trim();
    if trimmed.is_empty() {
        return Err("Invalid path".into());
    }
    let expanded = expand_home(trimmed);
    if expanded.is_absolute() {
        let relative = expanded
            .strip_prefix(root)
            .map_err(|_| "Path is outside the project".to_string())?;
        let relative = relative.to_string_lossy().into_owned();
        return resolve_repo_path(root, &relative);
    }
    resolve_repo_path(root, trimmed)
}

pub(super) fn validate_id(value: &str, label: &str) -> AppResult<()> {
    if value.is_empty()
        || !value
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_'))
    {
        return Err(format!("Invalid {label} id").into());
    }
    Ok(())
}
