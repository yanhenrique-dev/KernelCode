//! Bounded text, binary and base64 reads plus atomic text writes.

use std::io::{ErrorKind, Read, Write};
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

use crate::error::AppResult;
use crate::fs::{expand_home, MAX_ATTACHMENT_EMBED_BYTES, MAX_PREVIEW_BYTES, MAX_TEXT_FILE_BYTES};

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

/// Preview lines stop at this many bytes plus the ellipsis marker.
pub(super) const PREVIEW_LINE_MAX_BYTES: usize = 200;

/// Hard ceiling on the bytes a preview may read from disk.
pub(super) const PREVIEW_READ_MAX_BYTES: u64 = 1024 * 1024;

/// Cut a long preview line at a character boundary. A byte offset can fall
/// inside a multibyte character, and truncating there used to panic the whole
/// command instead of answering the preview.
pub(super) fn truncate_preview_line(line: &mut String) {
    let mut cut = PREVIEW_LINE_MAX_BYTES - 1;
    while cut > 0 && !line.is_char_boundary(cut) {
        cut -= 1;
    }
    line.truncate(cut);
    line.push('…');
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

pub(crate) fn read_binary_file_sync(path: &str) -> AppResult<Vec<u8>> {
    let path = expand_home(path);
    read_bounded(&path, MAX_PREVIEW_BYTES, || {
        format!(
            "File is too large to preview (maximum {} MB).",
            MAX_PREVIEW_BYTES / 1024 / 1024
        )
    })
}
