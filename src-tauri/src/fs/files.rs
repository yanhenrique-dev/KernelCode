//! File, attachment and image commands.
//!
//! The Git and GitHub command surface stays in the parent module; this module
//! owns operations on individual paths, from the editor round-trip to the
//! attachment and generated-image stores.

use std::io::{ErrorKind, Read, Write};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::Serialize;

use crate::error::{AppError, AppResult};
use tauri::{AppHandle, Manager};

use super::{
    expand_home, path_to_js, GENERATED_IMAGE_DIR, MAX_ATTACHMENT_EMBED_BYTES,
    MAX_DOCUMENT_IMAGE_BYTES, MAX_PREVIEW_BYTES, MAX_TEXT_FILE_BYTES,
};

fn resolve_under(parent: &Path, name: &str) -> AppResult<PathBuf> {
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

fn file_label(path: &Path, fallback: &str) -> String {
    path.file_name()
        .and_then(|n| n.to_str())
        .unwrap_or(fallback)
        .to_string()
}

fn already_exists(label: &str) -> String {
    format!(
        "A file or folder {label} already exists at this location. Please choose a different name."
    )
}

/// Create a file or folder under `parent`. `name` may contain `/` or `\` to
/// nest. Returns the created path.
#[tauri::command(async)]
pub fn create_path(parent: String, name: String, is_dir: bool) -> AppResult<String> {
    let parent_dir = expand_home(&parent);
    let dest = resolve_under(&parent_dir, &name)?;
    let label = file_label(&dest, &name);

    if dest.exists() {
        return Err(already_exists(&label).into());
    }

    if is_dir {
        std::fs::create_dir_all(&dest).map_err(|e| e.to_string())?;
    } else {
        if let Some(dir) = dest.parent() {
            std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
        }
        std::fs::File::create_new(&dest).map_err(|e| {
            if e.kind() == ErrorKind::AlreadyExists {
                already_exists(&label)
            } else {
                e.to_string()
            }
        })?;
    }

    Ok(dest.to_string_lossy().into_owned())
}

/// First few lines of a text file for tool previews.
#[tauri::command(async)]
pub fn read_file_preview(
    path: String,
    max_lines: usize,
    start_line: Option<usize>,
) -> AppResult<Vec<String>> {
    use std::io::{BufRead, BufReader};

    let path = expand_home(&path);
    let meta = std::fs::metadata(&path).map_err(|e| format!("{}: {e}", path.display()))?;
    if !meta.is_file() {
        return Err("Not a file".into());
    }

    let file = std::fs::File::open(&path).map_err(|e| e.to_string())?;
    // `lines()` allocates the whole line before `truncate_preview_line` cuts
    // it for display. Cap the bytes read so one gigantic line cannot exhaust
    // memory just to render twelve short rows.
    let reader = BufReader::new(file).take(PREVIEW_READ_MAX_BYTES);
    let limit = max_lines.clamp(1, 12);
    let start = start_line.unwrap_or(1).max(1);
    let mut lines = Vec::new();
    for (i, line) in reader.lines().enumerate() {
        let line_no = i + 1;
        if line_no < start {
            continue;
        }
        if lines.len() >= limit {
            break;
        }
        let mut line = line.map_err(|e| e.to_string())?;
        if line.contains('\0') {
            return Err("Binary file".into());
        }
        if line.len() > PREVIEW_LINE_MAX_BYTES {
            truncate_preview_line(&mut line);
        }
        lines.push(line);
    }
    Ok(lines)
}

/// Preview lines stop at this many bytes plus the ellipsis marker.
const PREVIEW_LINE_MAX_BYTES: usize = 200;

/// Hard ceiling on the bytes a preview may read from disk.
const PREVIEW_READ_MAX_BYTES: u64 = 1024 * 1024;

/// Cut a long preview line at a character boundary. A byte offset can fall
/// inside a multibyte character, and truncating there used to panic the whole
/// command instead of answering the preview.
fn truncate_preview_line(line: &mut String) {
    let mut cut = PREVIEW_LINE_MAX_BYTES - 1;
    while cut > 0 && !line.is_char_boundary(cut) {
        cut -= 1;
    }
    line.truncate(cut);
    line.push('…');
}

const MAX_STAT_FILES: usize = 64;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileMtime {
    pub(crate) path: String,
    pub(crate) mtime_ms: Option<u64>,
}

fn file_mtime_ms(meta: &std::fs::Metadata) -> Option<u64> {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        // `as_millis()` is u128; a bare `as u64` would wrap on an absurd
        // (corrupt or hand-crafted) mtime. Clamp instead.
        .and_then(|d| u64::try_from(d.as_millis()).ok())
}

/// Metadata only — used to notice disk changes on currently open editors.
#[tauri::command(async)]
pub fn stat_files(paths: Vec<String>) -> AppResult<Vec<FileMtime>> {
    if paths.len() > MAX_STAT_FILES {
        return Err("Too many paths".into());
    }
    Ok(paths
        .into_iter()
        .map(|path| {
            let expanded = expand_home(&path);
            let mtime_ms = std::fs::metadata(&expanded)
                .ok()
                .filter(|meta| meta.is_file())
                .and_then(|meta| file_mtime_ms(&meta));
            FileMtime { path, mtime_ms }
        })
        .collect())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PathInfo {
    pub path: String,
    pub name: String,
    pub size: u64,
    pub is_dir: bool,
}

/// Metadata for files the composer is attaching (picker, drop, paste).
#[tauri::command(async)]
pub fn inspect_paths(paths: Vec<String>) -> Vec<PathInfo> {
    paths
        .into_iter()
        // Best-effort by design: a file picker can hand us an item that has
        // already been moved or deleted. Skipping it keeps the picker usable;
        // the composer reports the missing attachment when it is inserted.
        .filter_map(|path| inspect_path_sync(&path))
        .collect()
}

fn inspect_path_sync(path: &str) -> Option<PathInfo> {
    let path = expand_home(path);
    let meta = std::fs::metadata(&path).ok()?;
    let name = path
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or(path.to_str().unwrap_or("attachment"))
        .to_string();
    Some(PathInfo {
        path: path_to_js(&path),
        name,
        size: meta.len(),
        is_dir: meta.is_dir(),
    })
}

/// Base64-encode a file so vision images can be sent inline over ACP.
#[tauri::command]
pub async fn read_file_base64(path: String) -> AppResult<String> {
    tauri::async_runtime::spawn_blocking(move || read_file_base64_sync(&path))
        .await
        .map_err(|e| AppError::from(e.to_string()))?
}

/// Read a regular file with a cap on the bytes actually consumed.
///
/// A metadata check followed by `std::fs::read` is a TOCTOU pair: the file can
/// grow, or be swapped for a larger one, between the two calls. The cap is
/// therefore applied to the stream as well as to the reported length.
fn read_bounded(path: &Path, max: u64, too_large: impl FnOnce() -> String) -> AppResult<Vec<u8>> {
    let handle = std::fs::File::open(path).map_err(|e| format!("{}: {e}", path.display()))?;
    let meta = handle
        .metadata()
        .map_err(|e| format!("{}: {e}", path.display()))?;
    if !meta.is_file() {
        return Err("Not a file".into());
    }
    if meta.len() > max {
        return Err(too_large().into());
    }
    let mut bytes = Vec::with_capacity(usize::try_from(meta.len()).unwrap_or(0));
    handle
        .take(max.saturating_add(1))
        .read_to_end(&mut bytes)
        .map_err(|e| format!("{}: {e}", path.display()))?;
    if u64::try_from(bytes.len()).unwrap_or(u64::MAX) > max {
        return Err(too_large().into());
    }
    Ok(bytes)
}

pub(crate) fn read_file_base64_sync(path: &str) -> AppResult<String> {
    let path = expand_home(path);
    let bytes = read_bounded(&path, MAX_ATTACHMENT_EMBED_BYTES, || {
        format!(
            "File is too large to attach inline (maximum {} MB).",
            MAX_ATTACHMENT_EMBED_BYTES / 1024 / 1024
        )
    })?;
    Ok(base64::Engine::encode(
        &base64::engine::general_purpose::STANDARD,
        bytes,
    ))
}

/// Video containers the chat can stream; mirrors `VIDEO_MIME_TYPES` in the UI.
const STREAMABLE_VIDEO_EXTENSIONS: &[&str] = &[
    "mp4", "m4v", "mov", "webm", "ogv", "avi", "mkv", "mpg", "mpeg", "3gp", "3g2",
];

/// Let the asset protocol serve one local video, so a chat can stream it with
/// range requests instead of reading the whole file into memory. Only that
/// file, and only a video container, joins the scope. Returns the canonical
/// path the caller should load.
#[tauri::command]
pub fn allow_video_stream(app: AppHandle, path: String) -> AppResult<String> {
    let path = expand_home(&path)
        .canonicalize()
        .map_err(|e| e.to_string())?;
    let video = is_streamable_video(&path);
    if !video || !path.is_file() {
        return Err("Not a video file".into());
    }
    app.asset_protocol_scope()
        .allow_file(&path)
        .map_err(|e| e.to_string())?;
    Ok(path.to_string_lossy().into_owned())
}

pub(crate) fn is_streamable_video(path: &std::path::Path) -> bool {
    path.extension()
        .and_then(|ext| ext.to_str())
        .is_some_and(|ext| STREAMABLE_VIDEO_EXTENSIONS.contains(&ext.to_ascii_lowercase().as_str()))
}

/// Read a file as raw bytes for the image viewer.
///
/// Returns an `ipc::Response`, which reaches the webview as an ArrayBuffer, so
/// previews skip the 33% base64 inflation that inline attachments pay. The
/// caller decides what the bytes are by sniffing them; this only guards size.
#[tauri::command]
pub async fn read_binary_file(path: String) -> AppResult<tauri::ipc::Response> {
    let bytes = tauri::async_runtime::spawn_blocking(move || read_binary_file_sync(&path))
        .await
        .map_err(|e| e.to_string())??;
    Ok(tauri::ipc::Response::new(bytes))
}

pub(crate) fn read_binary_file_sync(path: &str) -> AppResult<Vec<u8>> {
    let path = expand_home(path);
    read_bounded(&path, MAX_PREVIEW_BYTES, || {
        format!(
            "File is too large to preview (maximum {} MB).",
            MAX_PREVIEW_BYTES / 1024 / 1024
        )
    })
}

/// Read an image that a Markdown document in a project shows.
///
/// The document is untrusted, so `path` must be relative to `root` and the
/// file must resolve inside it with symlinks followed: a README cannot pull in
/// a file from elsewhere on disk. The caller sniffs the bytes, as for
/// `read_binary_file`.
#[tauri::command]
pub async fn read_project_image(root: String, path: String) -> AppResult<tauri::ipc::Response> {
    let bytes = tauri::async_runtime::spawn_blocking(move || {
        read_project_image_sync(Path::new(&root), Path::new(&path))
    })
    .await
    .map_err(|e| e.to_string())??;
    Ok(tauri::ipc::Response::new(bytes))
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

/// Persist a pasted blob so the agent has a real path to read.
///
/// With `cwd`, the copy goes inside the project (`.kernelcode/attachments`) so
/// the agent can read it; the project copy is excluded from Git through
/// `.git/info/exclude` and pruned after a day.
/// Without a usable `cwd` it falls back to the app data directory.
#[tauri::command]
pub async fn write_attachment(
    app: tauri::AppHandle,
    name: String,
    data: String,
    cwd: Option<String>,
) -> AppResult<String> {
    let dir = match cwd.as_deref().and_then(workspace_attachment_dir) {
        Some(dir) => {
            // The composer and the transcript render the copy through the
            // asset protocol; the static scope only covers the app data dir,
            // so a project copy is invisible until its folder is allowed.
            let _ = app.asset_protocol_scope().allow_directory(&dir, true);
            dir
        }
        None => crate::app_paths::data_dir(&app)?.join("attachments"),
    };
    tauri::async_runtime::spawn_blocking(move || {
        crate::app_paths::ensure_private_dir(&dir, false)?;
        write_attachment_in(&dir, &name, &data)
    })
    .await
    .map_err(|e| AppError::from(e.to_string()))?
}

/// `<project>/.kernelcode/attachments`, prepared for reading by the session.
///
/// Returns None when the path is not a local directory we can write to, and
/// then the caller keeps the app data copy instead.
fn workspace_attachment_dir(cwd: &str) -> Option<PathBuf> {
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

fn write_attachment_in(dir: &Path, name: &str, data: &str) -> AppResult<String> {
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
    for path in paths {
        let candidate = match PathBuf::from(path).canonicalize() {
            Ok(candidate) => candidate,
            Err(error) if error.kind() == ErrorKind::NotFound => continue,
            Err(error) => return Err(error.to_string().into()),
        };
        if !candidate.starts_with(&root) || !candidate.is_file() {
            return Err("Invalid generated image path".into());
        }
        std::fs::remove_file(candidate).map_err(|error| error.to_string())?;
    }
    Ok(())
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

/// Read a reasonably sized UTF-8 file for the editor.
#[tauri::command]
pub async fn read_text_file(path: String) -> AppResult<String> {
    tauri::async_runtime::spawn_blocking(move || read_text_file_sync(&path))
        .await
        .map_err(|e| AppError::from(e.to_string()))?
}

pub(crate) fn read_text_file_sync(path: &str) -> AppResult<String> {
    let path = expand_home(path);
    let bytes = read_bounded(&path, MAX_TEXT_FILE_BYTES, || {
        format!(
            "File is too large to edit (maximum {} MB).",
            MAX_TEXT_FILE_BYTES / 1024 / 1024
        )
    })?;
    if bytes.contains(&0) {
        return Err("Binary files cannot be edited.".into());
    }
    String::from_utf8(bytes).map_err(|_| "File is not valid UTF-8.".into())
}

/// Save a PNG exported by the UI. The bytes arrive as base64 and are checked
/// against the PNG signature before hitting the disk.
#[tauri::command]
pub async fn save_png_image(path: String, base64: String) -> AppResult<()> {
    crate::background_work::read(move || save_png_image_sync(&path, &base64)).await?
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

/// Atomically replace a text file from a temporary file in the same directory.
#[tauri::command]
pub async fn write_text_file(path: String, content: String) -> AppResult<()> {
    tauri::async_runtime::spawn_blocking(move || write_text_file_sync(&path, &content))
        .await
        .map_err(|e| AppError::from(e.to_string()))?
}

pub(crate) fn write_text_file_sync(path: &str, content: &str) -> AppResult<()> {
    if content.len() as u64 > MAX_TEXT_FILE_BYTES {
        return Err(format!(
            "File is too large to save (maximum {} MB).",
            MAX_TEXT_FILE_BYTES / 1024 / 1024
        )
        .into());
    }

    let requested = expand_home(path);
    let destination = if requested.exists() {
        std::fs::canonicalize(&requested).map_err(|e| format!("{}: {e}", requested.display()))?
    } else {
        requested
    };
    if destination.is_dir() {
        return Err("Cannot save text to a directory.".into());
    }

    let parent = destination
        .parent()
        .ok_or_else(|| "File has no parent directory.".to_string())?;
    let name = destination
        .file_name()
        .and_then(|value| value.to_str())
        .ok_or_else(|| "Invalid file name.".to_string())?;
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();

    let mut options = std::fs::OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        // This temp file holds the new content before the destination's
        // permissions are copied onto it. Do not leave it at the umask default
        // (often 0644) in a shared directory.
        options.mode(0o600);
    }

    let mut temporary = None;
    for attempt in 0..100 {
        let candidate = parent.join(format!(
            ".{name}.kernelcode-{}-{stamp}-{attempt}.tmp",
            std::process::id()
        ));
        match options.open(&candidate) {
            Ok(file) => {
                temporary = Some((candidate, file));
                break;
            }
            Err(error) if error.kind() == ErrorKind::AlreadyExists => continue,
            Err(error) => return Err(format!("{}: {error}", candidate.display()).into()),
        }
    }

    let (temporary_path, mut file) =
        temporary.ok_or_else(|| "Could not create a temporary save file.".to_string())?;
    let write_result = (|| -> AppResult<()> {
        file.write_all(content.as_bytes())
            .map_err(|e| e.to_string())?;
        file.sync_all().map_err(|e| e.to_string())?;
        if let Ok(meta) = std::fs::metadata(&destination) {
            std::fs::set_permissions(&temporary_path, meta.permissions())
                .map_err(|e| e.to_string())?;
        }
        drop(file);
        std::fs::rename(&temporary_path, &destination).map_err(|e| e.to_string())?;
        if let Ok(dir) = std::fs::File::open(parent) {
            let _ = dir.sync_all();
        }
        Ok(())
    })();

    if write_result.is_err() {
        let _ = std::fs::remove_file(&temporary_path);
    }
    write_result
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

/// Rename `path` to `name` (relative to the current parent; `/` nests).
#[tauri::command]
pub async fn rename_path(path: String, name: String) -> AppResult<String> {
    tauri::async_runtime::spawn_blocking(move || rename_path_sync(&path, &name))
        .await
        .map_err(|e| AppError::from(e.to_string()))?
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

#[tauri::command]
pub async fn delete_path(path: String) -> AppResult<()> {
    tauri::async_runtime::spawn_blocking(move || delete_path_sync(&path))
        .await
        .map_err(|e| AppError::from(e.to_string()))?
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

#[tauri::command]
pub async fn copy_path(from: String, dest_parent: String) -> AppResult<String> {
    tauri::async_runtime::spawn_blocking(move || copy_path_sync(&from, &dest_parent))
        .await
        .map_err(|e| AppError::from(e.to_string()))?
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

#[tauri::command]
pub async fn move_path(from: String, dest_parent: String) -> AppResult<String> {
    tauri::async_runtime::spawn_blocking(move || move_path_sync(&from, &dest_parent))
        .await
        .map_err(|e| AppError::from(e.to_string()))?
}

#[tauri::command]
pub async fn reveal_path(path: String) -> AppResult<()> {
    // On Linux `xdg-open` can stay alive until the file manager window closes;
    // waiting on it from the main thread hangs the UI.
    tauri::async_runtime::spawn_blocking(move || reveal_path_sync(&path))
        .await
        .map_err(|e| AppError::from(e.to_string()))?
}

fn reveal_path_sync(path: &str) -> AppResult<()> {
    let path = expand_home(path);
    if !path.exists() {
        return Err(format!("{}: No such file or directory", path.display()).into());
    }
    // `Url::from_file_path` percent-encodes spaces and non-ASCII the way the
    // file manager protocol expects.
    let uri = url::Url::from_file_path(&path)
        .map(|url| url.to_string())
        .map_err(|_| format!("{}: Could not build a file URI", path.display()))?;
    // Revealing (selecting) the item beats opening its folder, but it needs a
    // file manager on the session bus; xdg-open is the portable fallback.
    if dbus_show_items(&uri).is_ok() {
        return Ok(());
    }
    let parent = path
        .parent()
        .ok_or_else(|| "File has no parent directory.".to_string())?;
    let status = Command::new("xdg-open")
        .arg(parent)
        .status()
        .map_err(|e| e.to_string())?;
    if !status.success() {
        return Err("Could not open the containing folder.".into());
    }
    Ok(())
}

/// `org.freedesktop.FileManager1.ShowItems` over the session bus. Returns the
/// process status so the caller can fall back when no manager is registered.
fn dbus_show_items(uri: &str) -> AppResult<()> {
    if let Ok(status) = Command::new("dbus-send")
        .args([
            "--session",
            "--print-reply",
            "--dest=org.freedesktop.FileManager1",
            "/org/freedesktop/FileManager1",
            "org.freedesktop.FileManager1.ShowItems",
            // dbus-send treats quotes here literally: including them made the
            // file manager receive `"file:///…` and resolve it as a relative
            // path under home. The URI is already percent-encoded.
            &format!("array:string:{uri}"),
            "string:",
        ])
        .status()
    {
        if status.success() {
            return Ok(());
        }
    }
    let status = Command::new("gdbus")
        .args([
            "call",
            "--session",
            "--dest",
            "org.freedesktop.FileManager1",
            "--object-path",
            "/org/freedesktop/FileManager1",
            "--method",
            "org.freedesktop.FileManager1.ShowItems",
            // GVariant string literals are single-quoted with backslash
            // escapes. A file name can contain `'` or `\`, so escape both
            // before embedding the URI instead of producing invalid syntax.
            &format!("['{}']", uri.replace('\\', "\\\\").replace('\'', "\\'")),
            "\"\"",
        ])
        .status()
        .map_err(|e| e.to_string())?;
    if status.success() {
        return Ok(());
    }
    Err("No file manager handled the reveal request.".into())
}

#[tauri::command]
pub async fn open_path_with_default_app(path: String) -> AppResult<()> {
    // The Tauri opener command needs a static path scope, and its detached
    // launcher cannot report a failing `open` process back to the UI.
    tauri::async_runtime::spawn_blocking(move || {
        let path = expand_home(&path);
        if !path.is_absolute() {
            return Err("Expected an absolute file path".to_string());
        }
        std::fs::metadata(&path).map_err(|error| format!("{}: {error}", path.display()))?;
        open::that(&path).map_err(|error| error.to_string())
    })
    .await
    .map_err(|error| AppError::from(error.to_string()))?
    .map_err(AppError::from)
}

/// Opens an http(s)/file URL with the desktop default app. On Linux the `open`
/// crate goes through `gio open` or `xdg-open`, which covers KDE and GNOME.
#[tauri::command]
pub async fn open_url_system(url: String) -> AppResult<()> {
    let scheme = url.split_once("://").map(|(prefix, _)| prefix);
    if !matches!(scheme, Some("http" | "https" | "file")) {
        return Err("Only http, https and file URLs can be opened".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        open::that(&url).map_err(|error| error.to_string())
    })
    .await
    .map_err(|error| AppError::from(error.to_string()))?
    .map_err(AppError::from)
}

#[cfg(test)]
mod workspace_attachment_tests {
    use super::*;

    fn project(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "kernelcode-workspace-{name}-{}",
            std::process::id()
        ));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn stages_inside_the_project_and_excludes_it_from_git_once() {
        let root = project("stage");
        std::fs::create_dir_all(root.join(".git/info")).unwrap();

        let dir = workspace_attachment_dir(root.to_str().unwrap()).expect("staging dir");
        assert_eq!(dir, root.join(".kernelcode").join("attachments"));

        workspace_attachment_dir(root.to_str().unwrap());
        let exclude = std::fs::read_to_string(root.join(".git/info/exclude")).unwrap();
        assert_eq!(exclude.matches(".kernelcode/").count(), 1);

        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn keeps_the_app_data_fallback_for_folders_it_cannot_write() {
        assert!(workspace_attachment_dir("").is_none());
        assert!(workspace_attachment_dir("remote://host/work").is_none());
        assert!(workspace_attachment_dir("relative/path").is_none());
        assert!(workspace_attachment_dir("/definitely/not/a/folder").is_none());
    }

    #[test]
    fn preview_truncates_a_multibyte_line_on_a_character_boundary() {
        let root = project("preview-multibyte");
        let path = root.join("long.txt");
        let line = "é".repeat(120);
        std::fs::write(&path, format!("{line}\n")).unwrap();

        let preview = read_file_preview(path.to_string_lossy().into_owned(), 4, None).unwrap();

        assert_eq!(preview.len(), 1);
        assert!(preview[0].ends_with('…'));
        assert!(!preview[0].contains('\u{fffd}'));
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn preview_truncates_a_long_ascii_line_to_the_display_width() {
        let root = project("preview-ascii");
        let path = root.join("long.txt");
        std::fs::write(&path, format!("{}\n", "a".repeat(500))).unwrap();

        let preview = read_file_preview(path.to_string_lossy().into_owned(), 1, None).unwrap();

        assert_eq!(
            preview[0].len(),
            PREVIEW_LINE_MAX_BYTES - 1 + '…'.len_utf8()
        );
        assert!(preview[0].ends_with('…'));
        let _ = std::fs::remove_dir_all(&root);
    }
}
