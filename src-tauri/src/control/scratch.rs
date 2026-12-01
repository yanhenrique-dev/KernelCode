//! Private per-worker scratch directories and their temp environment.

use std::path::{Path, PathBuf};
use std::process::Command;

use crate::error::{AppError, AppResult};

pub(super) fn create_worker_scratch() -> AppResult<PathBuf> {
    let path = std::env::temp_dir().join(format!("kernelcode-worker-{}", uuid::Uuid::new_v4()));
    let builder = std::fs::DirBuilder::new();
    #[cfg(unix)]
    let builder = {
        use std::os::unix::fs::DirBuilderExt;
        let mut builder = builder;
        builder.mode(0o700);
        builder
    };
    builder.create(&path).map_err(|e| e.to_string())?;
    std::fs::canonicalize(path)
        .map_err(|e| e.to_string())
        .map_err(AppError::from)
}

pub(super) fn remove_worker_scratch(path: &Path) {
    let Some(name) = path.file_name().and_then(|name| name.to_str()) else {
        return;
    };
    if !name.starts_with("kernelcode-worker-") {
        return;
    }
    let _ = std::fs::remove_dir_all(path);
}

/// Remove scratch directories left by a previous process. The app is
/// single-instance, so no live worker owns these at startup.
pub(super) fn sweep_worker_scratch() {
    let Ok(entries) = std::fs::read_dir(std::env::temp_dir()) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        let Some(name) = path.file_name().and_then(|name| name.to_str()) else {
            continue;
        };
        if name.starts_with("kernelcode-worker-") && path.is_dir() {
            let _ = std::fs::remove_dir_all(&path);
        }
    }
}

pub(super) fn configure_worker_scratch(cmd: &mut Command, path: &Path) {
    // Native temp-file helpers and shell mktemp use the same private scope
    // that is named in the worker's assignment prompt.
    cmd.env("TMPDIR", path).env("TMP", path).env("TEMP", path);
}
