//! Snapshot blob and manifest file I/O: writes, reads, file modes and
//! on-disk serialization.

use std::io::Write;
use std::path::{Path, PathBuf};

use crate::error::{AppError, AppResult};
use crate::fs::MAX_TEXT_FILE_BYTES;

use super::{FileState, Manifest, SnapshotKind};

pub(crate) fn snapshot_file(dir: &Path, root: &Path, relative: &str) -> AppResult<SnapshotKind> {
    snapshot_file_at(&dir.join("files"), root, relative)
}

pub(crate) fn snapshot_after_file(
    dir: &Path,
    root: &Path,
    relative: &str,
) -> AppResult<SnapshotKind> {
    snapshot_file_at(&dir.join("after"), root, relative)
}

pub(crate) fn snapshot_file_at(
    blob_root: &Path,
    root: &Path,
    relative: &str,
) -> AppResult<SnapshotKind> {
    // Validate the relative before touching the worktree. The blob-path check
    // below would also reject it, but only *after* we had already read a file.
    state_blob_path(blob_root, relative)?;
    let abs = root.join(relative);
    let meta = match std::fs::symlink_metadata(&abs) {
        Ok(meta) => meta,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            write_snapshot_blob(blob_root, relative, &[])?;
            return Ok(SnapshotKind::Missing);
        }
        Err(error) => return Err(error.to_string().into()),
    };
    if meta.file_type().is_symlink() || !meta.is_file() {
        return Ok(SnapshotKind::Skipped);
    }
    if meta.len() > MAX_TEXT_FILE_BYTES {
        return Ok(SnapshotKind::Skipped);
    }
    let bytes = std::fs::read(&abs).map_err(|e| e.to_string())?;
    let blob = write_snapshot_blob(blob_root, relative, &bytes)?;
    set_file_mode(&blob, file_mode(&abs))?;
    Ok(SnapshotKind::Contents)
}

/// Returns the path so callers can apply the original file mode afterwards.
fn write_snapshot_blob(blob_root: &Path, relative: &str, bytes: &[u8]) -> AppResult<PathBuf> {
    let blob = state_blob_path(blob_root, relative)?;
    write_atomic(&blob, bytes)?;
    Ok(blob)
}

/// Replace `path` with `bytes` atomically. A crash or a failed write must
/// never leave a truncated snapshot or a partially restored worktree file.
fn write_atomic(path: &Path, bytes: &[u8]) -> AppResult<()> {
    let parent = path.parent().ok_or("Invalid checkpoint path")?;
    std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    let name = path.file_name().ok_or("Invalid checkpoint path")?;
    let mut tmp_name = std::ffi::OsString::from(name);
    tmp_name.push(format!(".kc-tmp-{}", uuid::Uuid::new_v4()));
    let tmp = parent.join(tmp_name);
    // A rename replaces the inode, so carry over the destination's mode.
    let existing_mode = file_mode(path);
    let result: AppResult<()> = (|| {
        let mut file = std::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&tmp)
            .map_err(|e| e.to_string())?;
        file.write_all(bytes).map_err(|e| e.to_string())?;
        file.sync_all().map_err(|e| e.to_string())?;
        drop(file);
        set_file_mode(&tmp, existing_mode)?;
        std::fs::rename(&tmp, path).map_err(|e| e.to_string())?;
        #[cfg(unix)]
        std::fs::File::open(parent)
            .and_then(|dir| dir.sync_all())
            .map_err(|e| e.to_string())?;
        Ok(())
    })();
    if result.is_err() {
        let _ = std::fs::remove_file(&tmp);
    }
    result
}

pub(crate) fn file_mode(path: &Path) -> Option<u32> {
    use std::os::unix::fs::PermissionsExt;
    std::fs::symlink_metadata(path)
        .ok()
        .filter(|meta| meta.is_file() && !meta.file_type().is_symlink())
        .map(|meta| meta.permissions().mode() & 0o777)
}

pub(crate) fn set_file_mode(path: &Path, mode: Option<u32>) -> AppResult<()> {
    use std::os::unix::fs::PermissionsExt;
    if let Some(mode) = mode {
        std::fs::set_permissions(path, std::fs::Permissions::from_mode(mode))
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

pub(crate) fn snapshot_mode(blob_root: &Path, relative: &str, kind: SnapshotKind) -> Option<u32> {
    if kind != SnapshotKind::Contents {
        return None;
    }
    state_blob_path(blob_root, relative)
        .ok()
        .and_then(|path| file_mode(&path))
}

pub(crate) fn read_snapshot(dir: &Path, relative: &str, kind: SnapshotKind) -> FileState {
    read_snapshot_at(&dir.join("files"), relative, kind)
}

pub(crate) fn read_after_snapshot(dir: &Path, relative: &str, kind: SnapshotKind) -> FileState {
    read_snapshot_at(&dir.join("after"), relative, kind)
}

pub(crate) fn read_snapshot_at(blob_root: &Path, relative: &str, kind: SnapshotKind) -> FileState {
    match kind {
        SnapshotKind::Missing => FileState::Missing,
        SnapshotKind::Skipped => FileState::Skipped,
        SnapshotKind::Contents => match state_blob_path(blob_root, relative) {
            Ok(path) => match std::fs::read(&path) {
                Ok(bytes) => FileState::Contents(bytes),
                // A snapshot that exists but cannot be read is not a deleted
                // file. Reporting Missing here could make an undo drop a file.
                Err(_) => FileState::Skipped,
            },
            Err(_) => FileState::Skipped,
        },
    }
}

pub(crate) fn read_worktree(root: &Path, relative: &str) -> FileState {
    let abs = root.join(relative);
    let meta = match std::fs::symlink_metadata(&abs) {
        Ok(meta) => meta,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return FileState::Missing,
        Err(_) => return FileState::Skipped,
    };
    // symlink_metadata does not follow links: a link inside the project must
    // not make us read a file outside it.
    if !meta.is_file() {
        return FileState::Skipped;
    }
    if meta.len() > MAX_TEXT_FILE_BYTES {
        return FileState::Skipped;
    }
    match std::fs::read(&abs) {
        Ok(bytes) => FileState::Contents(bytes),
        // An unreadable file is not an absent one.
        Err(_) => FileState::Skipped,
    }
}

pub(crate) fn state_is_binary(state: &FileState) -> bool {
    matches!(state, FileState::Contents(bytes) if bytes.contains(&0))
}

pub(crate) fn state_text(state: FileState) -> String {
    match state {
        FileState::Contents(bytes) => String::from_utf8_lossy(&bytes).into_owned(),
        FileState::Missing | FileState::Skipped => String::new(),
    }
}

pub(crate) fn write_worktree(path: &Path, bytes: &[u8]) -> AppResult<()> {
    if path.is_dir() {
        return Err(format!("{} is a directory", path.display()).into());
    }
    write_atomic(path, bytes)
}

pub(crate) fn remove_worktree(root: &Path, relative: &str) -> AppResult<()> {
    let abs = root.join(relative);
    match std::fs::symlink_metadata(&abs) {
        Ok(meta) if meta.file_type().is_symlink() || meta.is_file() => {
            std::fs::remove_file(&abs).map_err(|e| e.to_string().into())
        }
        Ok(meta) if meta.is_dir() => {
            // A directory that replaced an absent baseline file may contain
            // work the user made after the checkpoint. Never delete it wholesale.
            if std::fs::read_dir(&abs)
                .map_err(|e| e.to_string())?
                .next()
                .is_some()
            {
                return Err(format!(
                    "{} is a non-empty directory; refusing to remove it",
                    abs.display()
                )
                .into());
            }
            std::fs::remove_dir(&abs).map_err(|e| e.to_string().into())
        }
        Ok(_) => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(error.to_string().into()),
    }
}

pub(crate) fn state_blob_path(blob_root: &Path, relative: &str) -> AppResult<PathBuf> {
    let path = Path::new(relative);
    if relative.is_empty()
        || relative
            .split('/')
            .any(|part| part.is_empty() || part == "." || part == "..")
        || !path
            .components()
            .all(|part| matches!(part, std::path::Component::Normal(_)))
    {
        return Err("Invalid path".into());
    }
    Ok(blob_root.join(relative))
}

pub(crate) fn read_manifest(dir: &Path) -> AppResult<Option<Manifest>> {
    let path = dir.join("manifest.json");
    match std::fs::symlink_metadata(&path) {
        Ok(meta) if meta.is_file() && !meta.file_type().is_symlink() => {}
        // A missing manifest is normal; anything else is not a manifest we
        // should trust (in particular, a link outside the checkpoint dir).
        Ok(_) => return Ok(None),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(error.to_string().into()),
    }
    let bytes = std::fs::read(&path).map_err(|e| e.to_string())?;
    serde_json::from_slice(&bytes).map_err(AppError::from)
}

pub(crate) fn write_manifest(dir: &Path, manifest: &Manifest) -> AppResult<()> {
    std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let dest = dir.join("manifest.json");
    let bytes = serde_json::to_vec_pretty(manifest).map_err(|e| e.to_string())?;
    write_atomic(&dest, &bytes)
}
