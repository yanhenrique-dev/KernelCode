//! Path creation, renaming, copying and deletion.

use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use crate::error::{AppError, AppResult};
use crate::fs::expand_home;

pub(super) fn resolve_under(parent: &Path, name: &str) -> AppResult<PathBuf> {
    if name.starts_with('/') || name.starts_with('\\') {
        return Err("A file or folder name cannot start with a slash.".into());
    }

    let trimmed = name.trim_end_matches(['/', '\\']);
    if trimmed.is_empty() || trimmed.chars().all(char::is_whitespace) {
        return Err("A file or folder name must be provided.".into());
    }

    let mut dest = parent.to_path_buf();
    for segment in trimmed.split(['/', '\\']) {
        if segment.is_empty() {
            continue;
        }
        if segment == "." || segment == ".." || segment.len() > 255 {
            return Err(format!(
                "The name {trimmed} is not valid as a file or folder name. Please choose a different name."
            ).into());
        }
        dest.push(segment);
    }

    if !dest.starts_with(parent) {
        return Err("Invalid path".into());
    }
    Ok(dest)
}

pub(super) fn file_label(path: &Path, fallback: &str) -> String {
    path.file_name()
        .and_then(|n| n.to_str())
        .unwrap_or(fallback)
        .to_string()
}

pub(super) fn already_exists(label: &str) -> String {
    format!(
        "A file or folder {label} already exists at this location. Please choose a different name."
    )
}

fn same_entry(a: &Path, b: &Path) -> bool {
    if a == b {
        return true;
    }
    {
        use std::os::unix::fs::MetadataExt;
        let Ok(a_meta) = std::fs::metadata(a) else {
            return false;
        };
        let Ok(b_meta) = std::fs::metadata(b) else {
            return false;
        };
        a_meta.dev() == b_meta.dev() && a_meta.ino() == b_meta.ino()
    }
}

pub(crate) fn split_stem_ext(name: &str) -> (&str, &str) {
    match name.rfind('.') {
        Some(i) if i > 0 => (&name[..i], &name[i..]),
        _ => (name, ""),
    }
}

fn unique_name_in(dir: &Path, name: &str) -> String {
    let (stem, ext) = split_stem_ext(name);
    let mut n = 0u32;
    loop {
        let candidate = match n {
            0 => name.to_string(),
            1 => format!("{stem} copy{ext}"),
            _ => format!("{stem} copy {n}{ext}"),
        };
        if std::fs::symlink_metadata(dir.join(&candidate)).is_err() {
            return candidate;
        }
        n += 1;
        if n > 1000 {
            let stamp = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap_or_default()
                .as_nanos();
            return format!("{stem} copy {stamp}{ext}");
        }
    }
}

/// Recursion is on the call stack: a pathologically deep tree would overflow
/// the stack, which aborts the process instead of returning an error.
const MAX_COPY_DEPTH: usize = 64;

fn copy_recursive(from: &Path, to: &Path, depth: usize) -> AppResult<()> {
    if depth > MAX_COPY_DEPTH {
        return Err("Folder is too deeply nested to copy".into());
    }
    let meta = std::fs::symlink_metadata(from).map_err(|e| format!("{}: {e}", from.display()))?;
    if meta.file_type().is_symlink() {
        // Recreate the link, never follow it. Following would copy files from
        // outside the chosen tree and turn link cycles into unbounded walks.
        let target = std::fs::read_link(from).map_err(|e| e.to_string())?;
        std::os::unix::fs::symlink(target, to)
            .map_err(|e| AppError::from(format!("{}: {e}", to.display())))?;
        return Ok(());
    }
    if meta.is_dir() {
        std::fs::create_dir(to).map_err(|e| format!("{}: {e}", to.display()))?;
        for ent in std::fs::read_dir(from).map_err(|e| format!("{}: {e}", from.display()))? {
            let ent = ent.map_err(|e| e.to_string())?;
            copy_recursive(&ent.path(), &to.join(ent.file_name()), depth + 1)?;
        }
        Ok(())
    } else {
        std::fs::copy(from, to)
            .map(|_| ())
            .map_err(|e| AppError::from(format!("{}: {e}", to.display())))
    }
}

pub(crate) fn rename_path_sync(path: &str, name: &str) -> AppResult<String> {
    let from = expand_home(path);
    if !from.exists() {
        return Err(format!("{}: No such file or directory", from.display()).into());
    }
    let parent = from
        .parent()
        .ok_or_else(|| "File has no parent directory.".to_string())?;
    let dest = resolve_under(parent, name)?;
    if same_entry(&from, &dest) {
        if from == dest {
            return Ok(from.to_string_lossy().into_owned());
        }
        // POSIX makes rename(A, B) a no-op when B is a hard link to A. There
        // is nothing to do, and the temporary-name dance used to leave a
        // hidden file behind while reporting success.
        return Err(already_exists(&file_label(&dest, name)).into());
    }
    if dest.exists() {
        return Err(already_exists(&file_label(&dest, name)).into());
    }
    if dest.starts_with(&from) {
        return Err("Cannot move a folder into itself.".into());
    }
    if let Some(dir) = dest.parent() {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    std::fs::rename(&from, &dest).map_err(|e| e.to_string())?;
    Ok(dest.to_string_lossy().into_owned())
}

pub(crate) fn delete_path_sync(path: &str) -> AppResult<()> {
    let path = expand_home(path);
    // `exists()`/`is_dir()` follow links: a symlink to a directory looked like
    // a directory and `remove_dir_all` refused it, while a dangling link looked
    // missing. `symlink_metadata` describes the entry itself, so a link is
    // always removed with `remove_file` and never followed.
    let meta = match std::fs::symlink_metadata(&path) {
        Ok(meta) => meta,
        Err(error) if error.kind() == ErrorKind::NotFound => {
            return Err(format!("{}: No such file or directory", path.display()).into());
        }
        Err(error) => return Err(format!("{}: {error}", path.display()).into()),
    };
    let result = if meta.is_dir() && !meta.file_type().is_symlink() {
        std::fs::remove_dir_all(&path)
    } else {
        std::fs::remove_file(&path)
    };
    result.map_err(|e| AppError::from(format!("{}: {e}", path.display())))
}

fn dir_contains(dir: &Path, dest_parent: &Path) -> bool {
    let dir = std::fs::canonicalize(dir).unwrap_or_else(|_| dir.to_path_buf());
    let dest_parent =
        std::fs::canonicalize(dest_parent).unwrap_or_else(|_| dest_parent.to_path_buf());
    dest_parent.starts_with(&dir)
}

pub(crate) fn copy_path_sync(from: &str, dest_parent: &str) -> AppResult<String> {
    let from = expand_home(from);
    if !from.exists() {
        return Err(format!("{}: No such file or directory", from.display()).into());
    }
    let dest_parent = expand_home(dest_parent);
    if !dest_parent.is_dir() {
        return Err(format!("{} is not a folder", dest_parent.display()).into());
    }
    if from.is_dir() && dir_contains(&from, &dest_parent) {
        return Err("Cannot paste a folder into itself.".into());
    }
    let name = unique_name_in(
        &dest_parent,
        &file_label(&from, from.to_str().unwrap_or("copy")),
    );
    let dest = dest_parent.join(&name);
    if let Err(error) = copy_recursive(&from, &dest, 0) {
        let _ = if dest.is_dir() {
            std::fs::remove_dir_all(&dest)
        } else {
            std::fs::remove_file(&dest)
        };
        return Err(error);
    }
    Ok(dest.to_string_lossy().into_owned())
}

pub(crate) fn move_path_sync(from: &str, dest_parent: &str) -> AppResult<String> {
    let from = expand_home(from);
    if !from.exists() {
        return Err(format!("{}: No such file or directory", from.display()).into());
    }
    let dest_parent = expand_home(dest_parent);
    if !dest_parent.is_dir() {
        return Err(format!("{} is not a folder", dest_parent.display()).into());
    }
    if from.is_dir() && dir_contains(&from, &dest_parent) {
        return Err("Cannot paste a folder into itself.".into());
    }
    let name = file_label(&from, from.to_str().unwrap_or("item"));
    let dest = dest_parent.join(&name);
    if same_entry(&from, &dest) {
        return Ok(from.to_string_lossy().into_owned());
    }
    if dest.exists() {
        return Err(already_exists(&name).into());
    }
    std::fs::rename(&from, &dest).map_err(|e| e.to_string())?;
    Ok(dest.to_string_lossy().into_owned())
}
