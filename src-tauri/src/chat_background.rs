use std::path::{Path, PathBuf};

use base64::Engine;
use sha2::{Digest, Sha256};
use tauri::AppHandle;

use crate::chat_background_import::{
    validate_file, validate_image, ImageInfo, MAX_BACKGROUND_BYTES,
};
use crate::chat_background_optimize::optimize;
use crate::error::{AppError, AppResult};
use crate::fs::expand_home;

fn backgrounds_dir(app: &AppHandle) -> AppResult<PathBuf> {
    let dir = crate::app_paths::data_dir(app)?.join("backgrounds");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

fn remove_existing_backgrounds(dir: &Path) -> AppResult<()> {
    let entries = std::fs::read_dir(dir).map_err(|e| e.to_string())?;
    for entry in entries {
        let entry = entry.map_err(|e| e.to_string())?;
        let name = entry.file_name();
        let Some(name) = name.to_str() else {
            continue;
        };
        if name == "chat-background" || name.starts_with("chat-background.") {
            match std::fs::remove_file(entry.path()) {
                Ok(()) => {}
                Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
                Err(error) => return Err(error.to_string().into()),
            }
        }
    }
    Ok(())
}

fn project_background_stem(project: &str) -> String {
    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for byte in project.trim().as_bytes() {
        hash ^= u64::from(*byte);
        hash = hash.wrapping_mul(0x100_0000_01b3);
    }
    format!("project-{hash:016x}")
}

fn remove_project_background(dir: &Path, project: &str) -> AppResult<()> {
    let stem = project_background_stem(project);
    let prefix = format!("{stem}.");
    let entries = std::fs::read_dir(dir).map_err(|e| e.to_string())?;
    for entry in entries {
        let entry = entry.map_err(|e| e.to_string())?;
        let name = entry.file_name();
        let Some(name) = name.to_str() else {
            continue;
        };
        if name == stem || name.starts_with(&prefix) {
            match std::fs::remove_file(entry.path()) {
                Ok(()) => {}
                Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
                Err(error) => return Err(error.to_string().into()),
            }
        }
    }
    Ok(())
}

fn managed_background_name(name: &str) -> bool {
    name == "chat-background"
        || name.starts_with("chat-background.")
        || (name.starts_with("project-") && name.contains('.'))
        || (name.starts_with("profile-") && name.contains('.'))
}

fn profile_background_name(hash: &str, extension: &str) -> String {
    format!("profile-{hash}.{extension}")
}

fn collect_unreferenced_in(dir: &Path, referenced: &[String]) -> AppResult<usize> {
    let referenced: std::collections::HashSet<String> = referenced
        .iter()
        .filter_map(|path| {
            Path::new(path)
                .file_name()
                .and_then(|name| name.to_str())
                .map(str::to_owned)
        })
        .collect();
    let mut removed = 0;
    for entry in std::fs::read_dir(dir).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        if !entry.file_type().map_err(|e| e.to_string())?.is_file() {
            continue;
        }
        let name = entry.file_name();
        let Some(name) = name.to_str() else {
            continue;
        };
        if name.starts_with('.') || !managed_background_name(name) {
            continue;
        }
        if referenced.contains(name) {
            continue;
        }
        match std::fs::remove_file(entry.path()) {
            Ok(()) => removed += 1,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
            Err(error) => return Err(error.to_string().into()),
        }
    }
    Ok(removed)
}

fn write_background_file(dir: &Path, project: Option<&str>, bytes: &[u8]) -> AppResult<String> {
    let info = validate_image(bytes)?;
    let (dest, temp) = if let Some(project) = project {
        if project.trim().is_empty() {
            return Err("Project is required".into());
        }
        let stem = project_background_stem(project);
        (
            dir.join(format!("{stem}.{}", info.extension)),
            dir.join(format!(".{stem}-upload")),
        )
    } else {
        (
            dir.join(format!("chat-background.{}", info.extension)),
            dir.join(".chat-background-upload"),
        )
    };

    // Write first so choosing the currently saved image remains safe.
    std::fs::write(&temp, bytes).map_err(|e| format!("{}: {e}", temp.display()))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&temp, std::fs::Permissions::from_mode(0o600))
            .map_err(|e| format!("{}: {e}", temp.display()))?;
    }
    if let Some(project) = project {
        remove_project_background(dir, project)?;
    } else {
        remove_existing_backgrounds(dir)?;
    }
    std::fs::rename(&temp, &dest).map_err(|e| format!("{}: {e}", dest.display()))?;
    Ok(dest.to_string_lossy().into_owned())
}

fn save_background_bytes_sync(
    app: &AppHandle,
    project: Option<&str>,
    bytes: &[u8],
) -> AppResult<String> {
    if bytes.len() as u64 > MAX_BACKGROUND_BYTES {
        return Err(format!(
            "Background is too large (maximum {} MB).",
            MAX_BACKGROUND_BYTES / 1024 / 1024
        )
        .into());
    }
    let dir = backgrounds_dir(app)?;
    write_background_file(&dir, project, bytes)
}

fn save_profile_background_bytes_sync(app: &AppHandle, bytes: &[u8]) -> AppResult<String> {
    if bytes.is_empty() {
        return Err("Profile image is empty.".into());
    }
    if bytes.len() as u64 > MAX_BACKGROUND_BYTES {
        return Err(format!(
            "Background is too large (maximum {} MB).",
            MAX_BACKGROUND_BYTES / 1024 / 1024
        )
        .into());
    }
    let info = validate_image(bytes)?;
    // The name comes from the bytes themselves, so two imports of the same
    // image share one file and a wrong header cannot overwrite another one.
    let hash = format!("{:x}", Sha256::digest(bytes));
    let dir = backgrounds_dir(app)?;
    let dest = dir.join(profile_background_name(&hash, info.extension));
    if dest.exists() {
        return Ok(dest.to_string_lossy().into_owned());
    }
    let temp = dir.join(format!(".profile-{hash}-upload"));
    std::fs::write(&temp, bytes).map_err(|e| format!("{}: {e}", temp.display()))?;
    std::fs::rename(&temp, &dest).map_err(|e| format!("{}: {e}", dest.display()))?;
    Ok(dest.to_string_lossy().into_owned())
}

fn read_validated_source(path: &str) -> AppResult<Vec<u8>> {
    let source = expand_home(path);
    let meta = std::fs::metadata(&source).map_err(|e| format!("{}: {e}", source.display()))?;
    if !meta.is_file() {
        return Err("Not a file".into());
    }
    if meta.len() > MAX_BACKGROUND_BYTES {
        return Err(format!(
            "Background is too large (maximum {} MB).",
            MAX_BACKGROUND_BYTES / 1024 / 1024
        )
        .into());
    }
    validate_file(&source)?;
    std::fs::read(&source)
        .map_err(|e| format!("{}: {e}", source.display()))
        .map_err(AppError::from)
}

/// Path-to-path import used by both the global and the per-project commands.
/// Optimization happens before any file in the background directory is
/// touched, so a failed decode leaves both the source and destination intact.
fn save_background_from_path_in_dir(
    dir: &Path,
    project: Option<&str>,
    source_path: &str,
) -> AppResult<String> {
    let bytes = read_validated_source(source_path)?;
    let stored = match optimize(&bytes)? {
        Some(optimized) => optimized.bytes,
        None => bytes,
    };
    write_background_file(dir, project, &stored)
}

fn save_chat_background_sync(app: &AppHandle, source_path: &str) -> AppResult<String> {
    let dir = backgrounds_dir(app)?;
    save_background_from_path_in_dir(&dir, None, source_path)
}

fn save_project_chat_background_sync(
    app: &AppHandle,
    project: &str,
    source_path: &str,
) -> AppResult<String> {
    if project.trim().is_empty() {
        return Err("Project is required".into());
    }
    let dir = backgrounds_dir(app)?;
    save_background_from_path_in_dir(&dir, Some(project), source_path)
}

fn decode_project_header(value: &str) -> AppResult<String> {
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(value)
        .map_err(|_| "Invalid project header.".to_string())?;
    String::from_utf8(bytes)
        .map_err(|_| "Invalid project header.".to_string())
        .map_err(AppError::from)
}

fn request_bytes(request: &tauri::ipc::Request<'_>) -> AppResult<Vec<u8>> {
    match request.body() {
        tauri::ipc::InvokeBody::Raw(bytes) => Ok(bytes.clone()),
        tauri::ipc::InvokeBody::Json(serde_json::Value::Array(items)) => items
            .iter()
            .map(|item| {
                item.as_u64()
                    .filter(|value| *value <= 255)
                    .map(|value| value as u8)
                    .ok_or_else(|| AppError::from("Invalid background bytes."))
            })
            .collect::<AppResult<Vec<u8>>>(),
        _ => Err("Expected raw background bytes.".into()),
    }
}

#[tauri::command]
pub async fn save_chat_background(app: AppHandle, source_path: String) -> AppResult<String> {
    tauri::async_runtime::spawn_blocking(move || save_chat_background_sync(&app, &source_path))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn save_chat_background_bytes(
    app: AppHandle,
    request: tauri::ipc::Request<'_>,
) -> AppResult<String> {
    let project = request
        .headers()
        .get("x-project")
        .and_then(|value| value.to_str().ok())
        .map(decode_project_header)
        .transpose()?;
    let bytes = request_bytes(&request)?;
    tauri::async_runtime::spawn_blocking(move || {
        save_background_bytes_sync(&app, project.as_deref(), &bytes)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Stores one image embedded in an appearance profile. The content hash
/// names the file, so importing the same profile twice reuses the bytes
/// already on disk.
#[tauri::command]
pub async fn save_profile_background_bytes(
    app: AppHandle,
    request: tauri::ipc::Request<'_>,
) -> AppResult<String> {
    let bytes = request_bytes(&request)?;
    tauri::async_runtime::spawn_blocking(move || save_profile_background_bytes_sync(&app, &bytes))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn validate_chat_background(path: String) -> AppResult<ImageInfo> {
    tauri::async_runtime::spawn_blocking(move || validate_file(&expand_home(&path)))
        .await
        .map_err(|e| e.to_string())?
}

/// Removes stored backgrounds no configuration points at anymore.
#[tauri::command]
pub async fn collect_chat_backgrounds(app: AppHandle, referenced: Vec<String>) -> AppResult<usize> {
    tauri::async_runtime::spawn_blocking(move || {
        let dir = backgrounds_dir(&app)?;
        collect_unreferenced_in(&dir, &referenced)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn remove_chat_background(app: AppHandle) -> AppResult<()> {
    tauri::async_runtime::spawn_blocking(move || {
        let dir = backgrounds_dir(&app)?;
        remove_existing_backgrounds(&dir)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn save_project_chat_background(
    app: AppHandle,
    project: String,
    source_path: String,
) -> AppResult<String> {
    tauri::async_runtime::spawn_blocking(move || {
        save_project_chat_background_sync(&app, &project, &source_path)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn remove_project_chat_background(app: AppHandle, project: String) -> AppResult<()> {
    tauri::async_runtime::spawn_blocking(move || {
        let dir = backgrounds_dir(&app)?;
        remove_project_background(&dir, &project)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn project_background_stems_are_stable_and_distinct() {
        assert_eq!(
            project_background_stem("/Users/me/agent"),
            project_background_stem("/Users/me/agent")
        );
        assert_ne!(
            project_background_stem("/Users/me/agent"),
            project_background_stem("/Users/other/agent")
        );
    }

    #[test]
    fn collects_only_unreferenced_managed_backgrounds() {
        let unique = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!(
            "kernelcode-backgrounds-{}-{unique}",
            std::process::id()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        for name in [
            "chat-background.png",
            "project-aaaaaaaaaaaaaaaa.webp",
            "notes.txt",
            ".chat-background-upload",
        ] {
            std::fs::write(dir.join(name), b"x").unwrap();
        }
        let keep = dir
            .join("chat-background.png")
            .to_string_lossy()
            .into_owned();
        assert_eq!(collect_unreferenced_in(&dir, &[keep]).unwrap(), 1);
        assert!(dir.join("chat-background.png").exists());
        assert!(!dir.join("project-aaaaaaaaaaaaaaaa.webp").exists());
        assert!(dir.join("notes.txt").exists());
        assert!(dir.join(".chat-background-upload").exists());
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn profile_backgrounds_are_managed_and_content_addressed() {
        let hash = "a".repeat(64);
        let name = profile_background_name(&hash, "webp");
        assert_eq!(name, format!("profile-{hash}.webp"));
        assert!(managed_background_name(&name));
        assert!(!managed_background_name("profile-without-extension"));
    }

    #[test]
    fn project_header_round_trips_utf8() {
        let project = "/home/me/projetos/ação";
        let encoded = base64::engine::general_purpose::STANDARD.encode(project);
        assert_eq!(decode_project_header(&encoded).unwrap(), project);
        assert!(decode_project_header("not base64!").is_err());
    }

    #[test]
    fn a_path_import_is_private_and_a_bad_source_leaves_no_partial_file() {
        let root = std::env::temp_dir().join(format!(
            "kernelcode-bg-import-{}-{}",
            std::process::id(),
            uuid::Uuid::new_v4()
        ));
        let dir = root.join("backgrounds");
        std::fs::create_dir_all(&dir).unwrap();
        let source = root.join("source.png");
        std::fs::write(
            &source,
            include_bytes!("../tests/fixtures/background-large.png"),
        )
        .unwrap();

        let saved = save_background_from_path_in_dir(&dir, None, source.to_str().unwrap()).unwrap();
        assert_eq!(&std::fs::read(&saved).unwrap()[8..12], b"WEBP");
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mode = std::fs::metadata(&saved).unwrap().permissions().mode() & 0o777;
            assert_eq!(mode, 0o600, "stored background is private");
        }

        let before = std::fs::read(&saved).unwrap();
        let bad = root.join("bad.png");
        std::fs::write(&bad, b"not an image").unwrap();
        assert!(save_background_from_path_in_dir(&dir, None, bad.to_str().unwrap()).is_err());
        assert_eq!(std::fs::read(&saved).unwrap(), before, "old file survives");
        assert!(!dir.join(".chat-background-upload").exists());
        assert!(bad.exists(), "the chosen file is untouched");
        std::fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn a_project_import_is_optimized_and_keeps_the_old_file_on_failure() {
        use std::io::Cursor;

        let root = std::env::temp_dir().join(format!(
            "kernelcode-project-bg-import-{}-{}",
            std::process::id(),
            uuid::Uuid::new_v4()
        ));
        let dir = root.join("backgrounds");
        std::fs::create_dir_all(&dir).unwrap();
        let project = "/repo/projeto";
        let source = root.join("source.png");
        std::fs::write(
            &source,
            include_bytes!("../tests/fixtures/background-large.png"),
        )
        .unwrap();

        let saved = save_background_from_path_in_dir(&dir, Some(project), source.to_str().unwrap())
            .unwrap();
        let name = Path::new(&saved)
            .file_name()
            .unwrap()
            .to_str()
            .unwrap()
            .to_string();
        assert!(name.starts_with("project-"), "unexpected name: {name}");
        let bytes = std::fs::read(&saved).unwrap();
        assert_eq!(&bytes[8..12], b"WEBP");
        let (width, height) = image::ImageReader::new(Cursor::new(bytes))
            .with_guessed_format()
            .unwrap()
            .into_dimensions()
            .unwrap();
        assert!(width <= 4096 && height <= 4096, "got {width}x{height}");
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mode = std::fs::metadata(&saved).unwrap().permissions().mode() & 0o777;
            assert_eq!(mode, 0o600, "stored background is private");
        }

        let before = std::fs::read(&saved).unwrap();
        let bad = root.join("bad.png");
        std::fs::write(&bad, b"not an image").unwrap();
        assert!(
            save_background_from_path_in_dir(&dir, Some(project), bad.to_str().unwrap()).is_err()
        );
        assert_eq!(
            std::fs::read(&saved).unwrap(),
            before,
            "old project file survives"
        );
        std::fs::remove_dir_all(&root).unwrap();
    }
}
