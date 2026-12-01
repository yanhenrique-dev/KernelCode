//! Attachment staging, generated images and project-local image reads.

use std::io::{ErrorKind, Read, Write};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use tauri::AppHandle;

use crate::error::AppResult;
use crate::fs::{
    expand_home, GENERATED_IMAGE_DIR, MAX_ATTACHMENT_EMBED_BYTES, MAX_DOCUMENT_IMAGE_BYTES,
    MAX_PREVIEW_BYTES,
};

/// Video containers the chat can stream; mirrors `VIDEO_MIME_TYPES` in the UI.
const STREAMABLE_VIDEO_EXTENSIONS: &[&str] = &[
    "mp4", "m4v", "mov", "webm", "ogv", "avi", "mkv", "mpg", "mpeg", "3gp", "3g2",
];

pub(crate) fn is_streamable_video(path: &std::path::Path) -> bool {
    path.extension()
        .and_then(|ext| ext.to_str())
        .is_some_and(|ext| STREAMABLE_VIDEO_EXTENSIONS.contains(&ext.to_ascii_lowercase().as_str()))
}

pub(crate) fn read_project_image_sync(root: &Path, path: &Path) -> AppResult<Vec<u8>> {
    use std::path::Component;
    if !path
        .components()
        .all(|part| matches!(part, Component::Normal(_) | Component::CurDir))
    {
        return Err("Image path must stay inside the project".into());
    }
    let root = std::fs::canonicalize(root).map_err(|e| format!("{}: {e}", root.display()))?;
    let joined = root.join(path);
    let file = std::fs::canonicalize(&joined).map_err(|e| format!("{}: {e}", joined.display()))?;
    if !file.starts_with(&root) {
        return Err("Image is outside the project".into());
    }
    let handle = std::fs::File::open(&file).map_err(|e| format!("{}: {e}", file.display()))?;
    let meta = handle
        .metadata()
        .map_err(|e| format!("{}: {e}", file.display()))?;
    if !meta.is_file() {
        return Err("Not a file".into());
    }
    let too_large = || {
        format!(
            "Image is too large to show (maximum {} MB).",
            MAX_DOCUMENT_IMAGE_BYTES / 1024 / 1024
        )
    };
    if meta.len() > MAX_DOCUMENT_IMAGE_BYTES {
        return Err(too_large().into());
    }
    let mut bytes = Vec::with_capacity(meta.len() as usize);
    handle
        .take(MAX_DOCUMENT_IMAGE_BYTES + 1)
        .read_to_end(&mut bytes)
        .map_err(|e| format!("{}: {e}", file.display()))?;
    if bytes.len() as u64 > MAX_DOCUMENT_IMAGE_BYTES {
        return Err(too_large().into());
    }
    Ok(bytes)
}

/// `<project>/.kernelcode/attachments`, prepared for reading by the session.
///
/// Returns None when the path is not a local directory we can write to, and
/// then the caller keeps the app data copy instead.
pub(super) fn workspace_attachment_dir(cwd: &str) -> Option<PathBuf> {
    if cwd.is_empty() || cwd.starts_with("remote://") || cwd == "~" {
        return None;
    }
    let root = Path::new(cwd);
    if !root.is_absolute() || !root.is_dir() {
        return None;
    }
    let dir = root.join(".kernelcode").join("attachments");
    std::fs::create_dir_all(&dir).ok()?;
    exclude_kernelcode_dir(root);
    // Do not prune by age: old files may still be referenced by messages.
    // A future cleanup must consult the sessions before deleting anything.
    Some(dir)
}

/// Keep `<project>/.kernelcode/` out of `git status` without editing a file the
/// user version-controls: `.git/info/exclude` belongs to this clone alone.
fn exclude_kernelcode_dir(root: &Path) {
    let Some(git) = git_dir(root) else { return };
    let info = common_git_dir(&git).join("info");
    if std::fs::create_dir_all(&info).is_err() {
        return;
    }
    let file = info.join("exclude");
    let marker = ".kernelcode/";
    let current = std::fs::read_to_string(&file).unwrap_or_default();
    if current.lines().any(|line| line.trim() == marker) {
        return;
    }
    let mut next = current;
    if !next.is_empty() && !next.ends_with('\n') {
        next.push('\n');
    }
    next.push_str(marker);
    next.push('\n');
    let _ = std::fs::write(&file, next);
}

fn git_dir(root: &Path) -> Option<PathBuf> {
    let dot = root.join(".git");
    if dot.is_dir() {
        return Some(dot);
    }
    // A worktree writes `.git` as a file pointing at the real git directory.
    let text = std::fs::read_to_string(&dot).ok()?;
    let target = Path::new(text.trim().strip_prefix("gitdir:")?.trim());
    Some(if target.is_absolute() {
        target.to_path_buf()
    } else {
        root.join(target)
    })
}

/// Worktrees keep `info/exclude` in the shared directory named by `commondir`.
fn common_git_dir(git: &Path) -> PathBuf {
    std::fs::read_to_string(git.join("commondir"))
        .ok()
        .map(|value| {
            let dir = Path::new(value.trim());
            if dir.is_absolute() {
                dir.to_path_buf()
            } else {
                git.join(dir)
            }
        })
        .unwrap_or_else(|| git.to_path_buf())
}

#[cfg(test)]
pub(crate) fn write_attachment_sync(name: &str, data: &str) -> AppResult<String> {
    let dir = std::env::temp_dir().join("kernelcode-attachments");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    write_attachment_in(&dir, name, data)
}

pub(super) fn write_attachment_in(dir: &Path, name: &str, data: &str) -> AppResult<String> {
    // Decode allocates from the input length, so the size check has to happen
    // before decoding — checking `bytes.len()` afterwards would be too late.
    let max_input = (MAX_ATTACHMENT_EMBED_BYTES as usize / 3 + 1) * 4;
    if data.len() > max_input {
        return Err(format!(
            "File is too large to attach (maximum {} MB).",
            MAX_ATTACHMENT_EMBED_BYTES / 1024 / 1024
        )
        .into());
    }
    let bytes = base64::Engine::decode(&base64::engine::general_purpose::STANDARD, data)
        .map_err(|_| "Attachment data is not valid base64.".to_string())?;
    if bytes.len() as u64 > MAX_ATTACHMENT_EMBED_BYTES {
        return Err(format!(
            "File is too large to attach (maximum {} MB).",
            MAX_ATTACHMENT_EMBED_BYTES / 1024 / 1024
        )
        .into());
    }
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    let path = dir.join(format!(
        "{}-{}-{}",
        std::process::id(),
        stamp,
        safe_attachment_name(name)
    ));
    // A pasted screenshot can be a picture of whatever was on screen, so keep
    // it owner-only rather than at the umask default of 0644 in a shared /tmp.
    let mut options = std::fs::OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    options
        .open(&path)
        .and_then(|mut file| file.write_all(&bytes))
        .map_err(|e| format!("{}: {e}", path.display()))?;
    Ok(path.to_string_lossy().into_owned())
}

pub(crate) fn delete_generated_images_sync(app: &AppHandle, paths: &[String]) -> AppResult<()> {
    let root = crate::app_paths::data_dir(app)
        .map_err(|error| error.to_string())?
        .join(GENERATED_IMAGE_DIR)
        .canonicalize()
        .map_err(|error| format!("Generated image directory is unavailable: {error}"))?;
    delete_generated_images_in(&root, paths)
}

/// Deletes each path independently. One invalid entry must not keep the other
/// images of a deleted session on disk, so failures are collected and returned
/// as a summary after every path has been tried.
pub(crate) fn delete_generated_images_in(root: &Path, paths: &[String]) -> AppResult<()> {
    let mut failures = Vec::new();
    for path in paths {
        if let Err(error) = delete_generated_image_in(root, path) {
            failures.push(error);
        }
    }
    if failures.is_empty() {
        return Ok(());
    }
    let first = failures.first().map(String::as_str).unwrap_or_default();
    Err(format!(
        "{} of {} generated image(s) could not be deleted: {first}",
        failures.len(),
        paths.len()
    )
    .into())
}

fn delete_generated_image_in(root: &Path, path: &str) -> Result<(), String> {
    let candidate = match PathBuf::from(path).canonicalize() {
        Ok(candidate) => candidate,
        Err(error) if error.kind() == ErrorKind::NotFound => return Ok(()),
        Err(error) => return Err(error.to_string()),
    };
    if !candidate.starts_with(root) || !candidate.is_file() {
        return Err("Invalid generated image path".into());
    }
    std::fs::remove_file(candidate).map_err(|error| error.to_string())
}

pub(crate) fn safe_attachment_name(name: &str) -> String {
    let leaf = Path::new(name)
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or("attachment");
    let cleaned: String = leaf
        .chars()
        .map(|ch| {
            if ch.is_ascii_alphanumeric() || ch == '.' || ch == '-' || ch == '_' {
                ch
            } else {
                '-'
            }
        })
        .collect();
    let trimmed = cleaned.trim_matches('.').trim_matches('-');
    if trimmed.is_empty() {
        "attachment".into()
    } else {
        trimmed.chars().take(80).collect()
    }
}

pub(crate) fn save_png_image_sync(path: &str, base64: &str) -> AppResult<()> {
    // Bound the IPC payload before decoding: decoding allocates from the
    // string length, so checking the decoded size afterwards would be too late.
    let max_input = (MAX_PREVIEW_BYTES as usize / 3 + 1) * 4;
    if base64.len() > max_input {
        return Err("Image is too large to save.".into());
    }
    let bytes = base64::Engine::decode(&base64::engine::general_purpose::STANDARD, base64)
        .map_err(|_| "Image data is not valid base64.".to_string())?;
    const PNG_SIGNATURE: [u8; 8] = [137, 80, 78, 71, 13, 10, 26, 10];
    if bytes.len() < PNG_SIGNATURE.len() || bytes[..PNG_SIGNATURE.len()] != PNG_SIGNATURE {
        return Err("Image data is not a PNG.".to_string().into());
    }
    let destination = expand_home(path);
    if destination.as_os_str().is_empty() {
        return Err("Choose a file path first.".to_string().into());
    }
    if let Some(parent) = destination.parent() {
        if !parent.as_os_str().is_empty() {
            std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
    }
    std::fs::write(&destination, bytes).map_err(|e| e.to_string())?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(label: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "kernelcode-generated-images-{label}-{}",
            uuid::Uuid::new_v4()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        dir.canonicalize().unwrap()
    }

    #[test]
    fn removes_the_remaining_files_after_an_invalid_path() {
        let root = temp_dir("partial");
        let first = root.join("first.png");
        let second = root.join("second.png");
        let outside = std::env::temp_dir().join(format!(
            "kernelcode-generated-images-outside-{}.png",
            uuid::Uuid::new_v4()
        ));
        std::fs::write(&first, b"first").unwrap();
        std::fs::write(&second, b"second").unwrap();
        std::fs::write(&outside, b"outside").unwrap();

        let paths = vec![
            first.to_string_lossy().into_owned(),
            outside.to_string_lossy().into_owned(),
            second.to_string_lossy().into_owned(),
        ];
        let error = delete_generated_images_in(&root, &paths)
            .unwrap_err()
            .to_string();
        assert!(error.contains("Invalid generated image path"), "{error}");
        assert!(!first.exists(), "files before the bad path must be removed");
        assert!(
            !second.exists(),
            "files after the bad path must still be removed"
        );
        assert!(outside.exists(), "paths outside the store must survive");

        std::fs::remove_file(outside).unwrap();
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn ignores_files_that_were_already_deleted() {
        let root = temp_dir("missing");
        let missing = root.join("gone.png").to_string_lossy().into_owned();
        delete_generated_images_in(&root, &[missing]).unwrap();
        std::fs::remove_dir_all(root).unwrap();
    }
}
