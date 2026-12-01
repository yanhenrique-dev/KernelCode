//! The Tauri entry points for the file, attachment and image surface.
//!
//! Each command keeps its original validation, blocking boundary and error
//! wording; the work is delegated to the text, metadata, assets, tree and
//! desktop modules.

use std::io::{ErrorKind, Read};
use std::path::Path;

use tauri::{AppHandle, Manager};

use crate::error::{AppError, AppResult};
use crate::fs::expand_home;

use super::assets::{
    is_streamable_video, read_project_image_sync, save_png_image_sync, workspace_attachment_dir,
    write_attachment_in,
};
use super::desktop::reveal_path_sync;
use super::metadata::{file_mtime_ms, inspect_path_sync, FileMtime, PathInfo, MAX_STAT_FILES};
use super::text::{
    read_binary_file_sync, read_file_base64_sync, read_text_file_sync, truncate_preview_line,
    write_text_file_sync, PREVIEW_LINE_MAX_BYTES, PREVIEW_READ_MAX_BYTES,
};
use super::tree::{
    already_exists, copy_path_sync, delete_path_sync, file_label, move_path_sync, rename_path_sync,
    resolve_under,
};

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

/// Base64-encode a file so vision images can be sent inline over ACP.
#[tauri::command]
pub async fn read_file_base64(path: String) -> AppResult<String> {
    tauri::async_runtime::spawn_blocking(move || read_file_base64_sync(&path))
        .await
        .map_err(|e| AppError::from(e.to_string()))?
}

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

/// Read a reasonably sized UTF-8 file for the editor.
#[tauri::command]
pub async fn read_text_file(path: String) -> AppResult<String> {
    tauri::async_runtime::spawn_blocking(move || read_text_file_sync(&path))
        .await
        .map_err(|e| AppError::from(e.to_string()))?
}

/// Save a PNG exported by the UI. The bytes arrive as base64 and are checked
/// against the PNG signature before hitting the disk.
#[tauri::command]
pub async fn save_png_image(path: String, base64: String) -> AppResult<()> {
    crate::background_work::read(move || save_png_image_sync(&path, &base64)).await?
}

/// Atomically replace a text file from a temporary file in the same directory.
#[tauri::command]
pub async fn write_text_file(path: String, content: String) -> AppResult<()> {
    tauri::async_runtime::spawn_blocking(move || write_text_file_sync(&path, &content))
        .await
        .map_err(|e| AppError::from(e.to_string()))?
}

/// Rename `path` to `name` (relative to the current parent; `/` nests).
#[tauri::command]
pub async fn rename_path(path: String, name: String) -> AppResult<String> {
    tauri::async_runtime::spawn_blocking(move || rename_path_sync(&path, &name))
        .await
        .map_err(|e| AppError::from(e.to_string()))?
}

#[tauri::command]
pub async fn delete_path(path: String) -> AppResult<()> {
    tauri::async_runtime::spawn_blocking(move || delete_path_sync(&path))
        .await
        .map_err(|e| AppError::from(e.to_string()))?
}

#[tauri::command]
pub async fn copy_path(from: String, dest_parent: String) -> AppResult<String> {
    tauri::async_runtime::spawn_blocking(move || copy_path_sync(&from, &dest_parent))
        .await
        .map_err(|e| AppError::from(e.to_string()))?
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
    use std::path::PathBuf;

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
