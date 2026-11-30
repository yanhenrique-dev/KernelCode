//! Appearance profiles are a single JSON file the user can move between
//! machines. Images travel inside the file as base64, addressed by their
//! content hash, so no absolute path ever leaves or enters the profile.

use serde_json::Value;

use crate::error::AppResult;
use crate::fs::expand_home;

/// The whole file, images included, has to stay under this.
pub const MAX_PROFILE_BYTES: u64 = 64 * 1024 * 1024;
pub const MAX_PROFILE_NAME_CHARS: usize = 80;
pub const MAX_PROFILE_IMAGES: usize = 8;
pub const MAX_PROFILE_IMAGE_BYTES: u64 = 25 * 1024 * 1024;

const IMAGE_EXTENSIONS: [&str; 7] = ["png", "jpg", "jpeg", "webp", "gif", "avif", "bmp"];

fn validate_profile_size(len: u64) -> AppResult<()> {
    if len > MAX_PROFILE_BYTES {
        return Err(format!(
            "Profile is too large (maximum {} MB).",
            MAX_PROFILE_BYTES / 1024 / 1024
        )
        .into());
    }
    Ok(())
}

fn is_hash(value: &str) -> bool {
    value.len() == 64 && value.bytes().all(|byte| byte.is_ascii_hexdigit())
}

fn is_hash_reference(value: &str) -> bool {
    value.strip_prefix("hash:").is_some_and(is_hash)
}

fn validate_config(config: &Value) -> AppResult<()> {
    let config = config
        .as_object()
        .ok_or("Profile config must be an object.")?;
    if config.get("v").and_then(Value::as_u64) != Some(1) {
        return Err("Profile config version is not supported.".into());
    }
    if let Some(source) = config.get("source") {
        let source = source
            .as_object()
            .ok_or("Profile background source must be an object.")?;
        let kind = source.get("kind").and_then(Value::as_str);
        if kind == Some("image") {
            let path = source
                .get("path")
                .and_then(Value::as_str)
                .ok_or("Profile image source has no path.")?;
            if !is_hash_reference(path) {
                return Err("Profile image paths must be content hashes.".into());
            }
        } else if source.get("path").is_some() {
            return Err("Profile image paths must be content hashes.".into());
        }
    }
    Ok(())
}

fn validate_images(images: &Value) -> AppResult<()> {
    let images = images
        .as_object()
        .ok_or("Profile images must be an object.")?;
    if images.len() > MAX_PROFILE_IMAGES {
        return Err(format!("Profile has too many images (maximum {MAX_PROFILE_IMAGES}).").into());
    }
    let max_data = MAX_PROFILE_IMAGE_BYTES.div_ceil(3) * 4;
    let mut total: u64 = 0;
    for (hash, image) in images {
        if !is_hash(hash) {
            return Err("Profile image keys must be content hashes.".into());
        }
        let image = image
            .as_object()
            .ok_or("Profile image entries must be objects.")?;
        image
            .get("ext")
            .and_then(Value::as_str)
            .map(str::to_ascii_lowercase)
            .filter(|value| IMAGE_EXTENSIONS.contains(&value.as_str()))
            .ok_or("Profile image extension is not supported.")?;
        let data = image
            .get("data")
            .and_then(Value::as_str)
            .filter(|value| !value.is_empty())
            .ok_or("Profile image data is missing.")?;
        let length = data.len() as u64;
        if length > max_data {
            return Err(format!(
                "Profile image is too large (maximum {} MB).",
                MAX_PROFILE_IMAGE_BYTES / 1024 / 1024
            )
            .into());
        }
        total = total.saturating_add(length);
        if total > MAX_PROFILE_BYTES {
            return Err("Profile images are too large.".into());
        }
    }
    Ok(())
}

/// Envelope validation only. The background configuration itself is normalized
/// by the webview, and each image is validated again when it is written.
pub fn validate_profile_json(text: &str) -> AppResult<()> {
    validate_profile_size(text.len() as u64)?;
    let value: Value = serde_json::from_str(text).map_err(|_| "Profile is not valid JSON.")?;
    let profile = value.as_object().ok_or("Profile must be a JSON object.")?;
    if profile.get("v").and_then(Value::as_u64) != Some(1) {
        return Err("Profile version is not supported.".into());
    }
    let name = profile
        .get("name")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .ok_or("Profile name is required.")?;
    if name.chars().count() > MAX_PROFILE_NAME_CHARS {
        return Err(format!(
            "Profile name is too long (maximum {MAX_PROFILE_NAME_CHARS} characters)."
        )
        .into());
    }
    let config = profile.get("config").ok_or("Profile config is required.")?;
    validate_config(config)?;
    if let Some(images) = profile.get("images") {
        validate_images(images)?;
    }
    Ok(())
}

fn write_profile_sync(path: &str, text: &str) -> AppResult<()> {
    validate_profile_json(text)?;
    let destination = expand_home(path);
    if destination.as_os_str().is_empty() {
        return Err("Choose a file path first.".into());
    }
    if let Some(parent) = destination
        .parent()
        .filter(|parent| !parent.as_os_str().is_empty())
    {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    // A fixed temp name in a user-chosen folder can be a symlink planted by
    // another process; writing through it would overwrite an arbitrary file.
    // Create an unpredictable, brand-new sibling instead, then rename it.
    let file_name = destination
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or("profile");
    let temp = destination.with_file_name(format!(
        ".{file_name}.{}.tmp",
        uuid::Uuid::new_v4().simple()
    ));
    let result = (|| -> AppResult<()> {
        use std::io::Write;
        let mut options = std::fs::OpenOptions::new();
        options.write(true).create_new(true);
        let mut file = options
            .open(&temp)
            .map_err(|e| format!("{}: {e}", temp.display()))?;
        file.write_all(text.as_bytes())
            .map_err(|e| format!("{}: {e}", temp.display()))?;
        drop(file);
        std::fs::rename(&temp, &destination)
            .map_err(|e| format!("{}: {e}", destination.display()).into())
    })();
    if result.is_err() {
        let _ = std::fs::remove_file(&temp);
    }
    result
}

fn read_profile_sync(path: &str) -> AppResult<String> {
    let source = expand_home(path);
    let meta = std::fs::metadata(&source).map_err(|e| format!("{}: {e}", source.display()))?;
    if !meta.is_file() {
        return Err("Not a file".into());
    }
    validate_profile_size(meta.len())?;
    let bytes = std::fs::read(&source).map_err(|e| format!("{}: {e}", source.display()))?;
    let text = String::from_utf8(bytes).map_err(|_| "Profile is not valid UTF-8.".to_string())?;
    validate_profile_json(&text)?;
    Ok(text)
}

#[tauri::command]
pub async fn save_appearance_profile(path: String, json: String) -> AppResult<()> {
    tauri::async_runtime::spawn_blocking(move || write_profile_sync(&path, &json))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn load_appearance_profile(path: String) -> AppResult<String> {
    tauri::async_runtime::spawn_blocking(move || read_profile_sync(&path))
        .await
        .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    fn hash() -> String {
        "a".repeat(64)
    }

    fn profile(images: &str, source: &str) -> String {
        format!(
            r#"{{"v":1,"name":"Noite","config":{{"v":1,"source":{source}}},"images":{images}}}"#
        )
    }

    #[test]
    fn accepts_a_minimal_profile() {
        let text = profile("{}", r#"{"kind":"none"}"#);
        assert!(validate_profile_json(&text).is_ok());
    }

    #[test]
    fn rejects_invalid_json_and_future_versions() {
        assert!(validate_profile_json("{").is_err());
        assert!(validate_profile_json(r#"{"v":2,"name":"x","config":{"v":1}}"#).is_err());
        assert!(validate_profile_json(r#"{"v":1,"name":"x","config":{"v":2}}"#).is_err());
    }

    #[test]
    fn rejects_missing_or_long_names() {
        assert!(validate_profile_json(r#"{"v":1,"name":"  ","config":{"v":1}}"#).is_err());
        let long = "x".repeat(MAX_PROFILE_NAME_CHARS + 1);
        assert!(
            validate_profile_json(&format!(r#"{{"v":1,"name":"{long}","config":{{"v":1}}}}"#))
                .is_err()
        );
    }

    #[test]
    fn rejects_absolute_paths_and_traversal_in_the_config() {
        let absolute = profile("{}", r#"{"kind":"image","path":"/etc/passwd"}"#);
        assert!(validate_profile_json(&absolute).is_err());
        let traversal = profile("{}", r#"{"kind":"image","path":"../backgrounds/x.png"}"#);
        assert!(validate_profile_json(&traversal).is_err());
        let hash_ref = profile(
            "{}",
            &format!(r#"{{"kind":"image","path":"hash:{}"}}"#, hash()),
        );
        assert!(validate_profile_json(&hash_ref).is_ok());
    }

    #[test]
    fn rejects_non_hash_image_keys_and_unknown_extensions() {
        let key = profile(
            r#"{"../evil":{"ext":"png","data":"aGk="}}"#,
            r#"{"kind":"none"}"#,
        );
        assert!(validate_profile_json(&key).is_err());
        let extension = profile(
            &format!(r#"{{"{}":{{"ext":"svg","data":"aGk="}}}}"#, hash()),
            r#"{"kind":"none"}"#,
        );
        assert!(validate_profile_json(&extension).is_err());
    }

    #[test]
    fn rejects_too_many_images() {
        let entries: Vec<String> = (0..=MAX_PROFILE_IMAGES)
            .map(|index| format!(r#""{:064x}":{{"ext":"png","data":"aGk="}}"#, index + 1))
            .collect();
        let text = profile(&format!("{{{}}}", entries.join(",")), r#"{"kind":"none"}"#);
        assert!(validate_profile_json(&text).is_err());
    }

    #[test]
    fn writes_and_reads_a_profile_atomically() {
        let unique = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!(
            "kernelcode-profile-{}-{unique}",
            std::process::id()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("night.json");
        let text = profile("{}", r#"{"kind":"none"}"#);
        write_profile_sync(&path.to_string_lossy(), &text).unwrap();
        assert_eq!(read_profile_sync(&path.to_string_lossy()).unwrap(), text);
        assert!(!path.with_extension("json.tmp").exists());
        std::fs::write(&path, r#"{"v":2,"name":"x","config":{"v":1}}"#).unwrap();
        assert!(read_profile_sync(&path.to_string_lossy()).is_err());
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
