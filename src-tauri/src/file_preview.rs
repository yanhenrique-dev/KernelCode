//! Serves the workspace file pane's HTML preview: the editor buffer is the
//! page, and its relative CSS, scripts, fonts and images are read from the
//! file's own folder through a short-lived, token-scoped URL.
//!
//! A preview never opens the disk to a page. The token names one folder, the
//! request may not climb out of it (symlinks included), hidden files are not
//! served, and only a fixed set of page assets has a content type.

use std::collections::HashMap;
use std::fmt::Write as _;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::{AppHandle, Manager, Runtime, State};

use crate::error::AppResult;
use crate::fs::{expand_home, MAX_TEXT_FILE_BYTES};
use crate::html_frame::with_bootstrap;

/// Scheme that serves the prepared page and its relative assets.
pub const SCHEME: &str = "monofile";

/// How long a preview keeps answering; every request extends it.
const PREVIEW_TTL: Duration = Duration::from_secs(12 * 60 * 60);
/// Live previews kept before the oldest is dropped.
const MAX_PREVIEWS: usize = 64;
/// Largest page body the editor may send.
const MAX_PAGE_BYTES: u64 = MAX_TEXT_FILE_BYTES;
/// Largest asset served to a page.
const MAX_ASSET_BYTES: u64 = 32 * 1024 * 1024;

/// The page runs its own inline scripts and loads its own assets, but it
/// cannot fetch data, frame, submit forms or leave the sandbox. Remote images
/// stay allowed: they are content, and the origin cannot read the reply.
const FILE_PREVIEW_CSP: &str = "sandbox allow-scripts; default-src 'none'; \
    script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; \
    img-src 'self' data: blob: https:; font-src 'self' data:; \
    media-src 'self' data: blob:; worker-src blob:; \
    connect-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'";

struct Preview {
    /// Folder of the open file: the only place a relative request may read.
    root: PathBuf,
    /// The open file itself; its request serves `body` instead of the disk.
    file_name: String,
    /// The editor buffer, so an unsaved draft still previews.
    body: String,
}

struct Entry {
    preview: Arc<Preview>,
    expires_at: Instant,
}

#[derive(Default)]
pub struct FilePreviews {
    entries: Mutex<HashMap<String, Entry>>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PreparedFilePreview {
    pub token: String,
    pub url: String,
}

/// Registers the editor's buffer as a preview and returns the URL the frame
/// loads. The token is released when the pane closes; it also expires.
#[tauri::command]
pub fn file_preview_prepare(
    previews: State<'_, FilePreviews>,
    path: String,
    body: String,
) -> AppResult<PreparedFilePreview> {
    if body.len() as u64 > MAX_PAGE_BYTES {
        return Err("File is too large to preview.".into());
    }
    let file =
        std::fs::canonicalize(expand_home(&path)).map_err(|error| format!("{path}: {error}"))?;
    if !file.is_file() {
        return Err("Not a file".into());
    }
    if !is_preview_page(&file) {
        return Err("Only HTML files can be previewed.".into());
    }
    let file_name = file
        .file_name()
        .and_then(|name| name.to_str())
        .ok_or("The file name is not valid UTF-8.")?
        .to_owned();
    let root = file
        .parent()
        .ok_or("The file has no folder.")?
        .to_path_buf();
    let token = uuid::Uuid::new_v4().simple().to_string();
    let url = format!(
        "{SCHEME}://localhost/{token}/{}",
        encode_segment(&file_name)
    );
    let mut entries = previews
        .entries
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    prune(&mut entries);
    entries.insert(
        token.clone(),
        Entry {
            preview: Arc::new(Preview {
                root,
                file_name,
                body,
            }),
            expires_at: Instant::now() + PREVIEW_TTL,
        },
    );
    Ok(PreparedFilePreview { token, url })
}

/// Forgets a preview the pane no longer shows. A missing token is not an error.
#[tauri::command]
pub fn file_preview_release(previews: State<'_, FilePreviews>, token: String) {
    let mut entries = previews
        .entries
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    entries.remove(&token);
}

/// Serves `<scheme>://localhost/<token>/<relative>`. The prepared file answers
/// with the editor's buffer; anything else is an asset read from its folder.
pub fn serve<R: Runtime>(
    app: &AppHandle<R>,
    request: &tauri::http::Request<Vec<u8>>,
) -> tauri::http::Response<Vec<u8>> {
    if request.method() != tauri::http::Method::GET {
        return not_found();
    }
    let Some((token, relative)) = split_request(request.uri().path()) else {
        return not_found();
    };
    let Some(previews) = app.try_state::<FilePreviews>() else {
        return not_found();
    };
    let Some(preview) = lookup(&previews, &token) else {
        return not_found();
    };
    if relative == preview.file_name {
        return html_response(&preview.body);
    }
    let Some(asset) = resolve_asset(&preview.root, &relative) else {
        return not_found();
    };
    let Some(content_type) = content_type(&asset) else {
        return not_found();
    };
    let Ok(bytes) = read_asset(&asset) else {
        return not_found();
    };
    // A page can navigate the frame to another HTML file in the same folder;
    // that page needs the same policy and chrome as the prepared one.
    if content_type.starts_with("text/html") {
        return html_response(&String::from_utf8_lossy(&bytes));
    }
    response(content_type, bytes)
}

fn lookup(previews: &FilePreviews, token: &str) -> Option<Arc<Preview>> {
    let now = Instant::now();
    let mut entries = previews
        .entries
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    let alive = entries.get(token).map(|entry| entry.expires_at > now);
    match alive {
        None => None,
        Some(false) => {
            entries.remove(token);
            None
        }
        Some(true) => entries.get_mut(token).map(|entry| {
            entry.expires_at = now + PREVIEW_TTL;
            Arc::clone(&entry.preview)
        }),
    }
}

fn prune(entries: &mut HashMap<String, Entry>) {
    let now = Instant::now();
    entries.retain(|_, entry| entry.expires_at > now);
    while entries.len() >= MAX_PREVIEWS {
        let Some(oldest) = entries
            .iter()
            .min_by_key(|(_, entry)| entry.expires_at)
            .map(|(token, _)| token.clone())
        else {
            break;
        };
        entries.remove(&oldest);
    }
}

/// `<token>/<encoded relative path>`, with a token that cannot be guessed.
fn split_request(path: &str) -> Option<(String, String)> {
    let path = path.strip_prefix('/')?;
    let (token, relative) = path.split_once('/')?;
    if token.is_empty() || token.len() > 64 || !token.bytes().all(|byte| byte.is_ascii_hexdigit()) {
        return None;
    }
    Some((token.to_owned(), decode_path(relative)?))
}

fn resolve_asset(root: &Path, relative: &str) -> Option<PathBuf> {
    if relative.is_empty() || relative.starts_with('/') || relative.contains('\0') {
        return None;
    }
    let mut candidate = root.to_path_buf();
    for part in relative.split('/') {
        match part {
            "" | "." => continue,
            ".." => return None,
            // Hidden files and folders (`.git`, `.env`, `.ssh`) stay private.
            part if part.starts_with('.') => return None,
            part => candidate.push(part),
        }
    }
    if candidate == root {
        return None;
    }
    let resolved = std::fs::canonicalize(candidate).ok()?;
    resolved.starts_with(root).then_some(resolved)
}

fn read_asset(path: &Path) -> std::io::Result<Vec<u8>> {
    let metadata = std::fs::metadata(path)?;
    if !metadata.is_file() || metadata.len() > MAX_ASSET_BYTES {
        return Err(std::io::Error::other("Asset is too large"));
    }
    std::fs::read(path)
}

fn is_preview_page(path: &Path) -> bool {
    path.extension()
        .and_then(|extension| extension.to_str())
        .is_some_and(|extension| {
            extension.eq_ignore_ascii_case("html") || extension.eq_ignore_ascii_case("htm")
        })
}

fn content_type(path: &Path) -> Option<&'static str> {
    let extension = path.extension()?.to_str()?.to_ascii_lowercase();
    Some(match extension.as_str() {
        "html" | "htm" => "text/html; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "js" | "mjs" | "cjs" => "text/javascript; charset=utf-8",
        "json" | "map" => "application/json; charset=utf-8",
        "txt" => "text/plain; charset=utf-8",
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "avif" => "image/avif",
        "bmp" => "image/bmp",
        "ico" => "image/x-icon",
        "woff" => "font/woff",
        "woff2" => "font/woff2",
        "ttf" => "font/ttf",
        "otf" => "font/otf",
        "wasm" => "application/wasm",
        "mp4" => "video/mp4",
        "webm" => "video/webm",
        "mp3" => "audio/mpeg",
        "wav" => "audio/wav",
        "ogg" => "audio/ogg",
        _ => return None,
    })
}

/// Percent-encode one URL path segment: the file name itself.
fn encode_segment(value: &str) -> String {
    let mut encoded = String::with_capacity(value.len());
    for byte in value.bytes() {
        if byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'.' | b'~') {
            encoded.push(byte as char);
        } else {
            let _ = write!(encoded, "%{byte:02X}");
        }
    }
    encoded
}

fn decode_path(value: &str) -> Option<String> {
    let bytes = value.as_bytes();
    let mut decoded = Vec::with_capacity(bytes.len());
    let mut index = 0;
    while index < bytes.len() {
        let byte = bytes[index];
        if byte == b'%' {
            let high = hex_value(*bytes.get(index + 1)?)?;
            let low = hex_value(*bytes.get(index + 2)?)?;
            decoded.push((high << 4) | low);
            index += 3;
        } else {
            decoded.push(byte);
            index += 1;
        }
    }
    String::from_utf8(decoded).ok()
}

fn hex_value(byte: u8) -> Option<u8> {
    match byte {
        b'0'..=b'9' => Some(byte - b'0'),
        b'a'..=b'f' => Some(byte - b'a' + 10),
        b'A'..=b'F' => Some(byte - b'A' + 10),
        _ => None,
    }
}

fn html_response(body: &str) -> tauri::http::Response<Vec<u8>> {
    tauri::http::Response::builder()
        .status(200)
        .header("Content-Type", "text/html; charset=utf-8")
        .header("Content-Security-Policy", FILE_PREVIEW_CSP)
        .header("Cache-Control", "no-store")
        .header("X-Content-Type-Options", "nosniff")
        .header("Referrer-Policy", "no-referrer")
        .body(with_bootstrap(body).into_bytes())
        .unwrap_or_else(|_| not_found())
}

fn response(content_type: &'static str, bytes: Vec<u8>) -> tauri::http::Response<Vec<u8>> {
    tauri::http::Response::builder()
        .status(200)
        .header("Content-Type", content_type)
        .header("Cache-Control", "no-store")
        .header("X-Content-Type-Options", "nosniff")
        .body(bytes)
        .unwrap_or_else(|_| not_found())
}

fn not_found() -> tauri::http::Response<Vec<u8>> {
    tauri::http::Response::builder()
        .status(404)
        .body(Vec::new())
        .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scratch(label: &str) -> PathBuf {
        let root = std::env::temp_dir().join(format!(
            "kernelcode-preview-{label}-{}",
            uuid::Uuid::new_v4()
        ));
        std::fs::create_dir_all(&root).unwrap();
        root
    }

    fn entry(expires_at: Instant) -> Entry {
        Entry {
            preview: Arc::new(Preview {
                root: PathBuf::from("/repo"),
                file_name: "page.html".into(),
                body: "<html></html>".into(),
            }),
            expires_at,
        }
    }

    #[test]
    fn encodes_and_decodes_the_file_name() {
        for name in [
            "page.html",
            "relatório final.html",
            "a#b?c%d.css",
            "com espaço.js",
        ] {
            let encoded = encode_segment(name);
            assert!(!encoded.contains(' '));
            assert!(!encoded.contains('#'));
            assert!(!encoded.contains('?'));
            assert_eq!(decode_path(&encoded).as_deref(), Some(name));
        }
        assert_eq!(encode_segment("relatório.html"), "relat%C3%B3rio.html");
    }

    #[test]
    fn accepts_only_a_hex_token_and_one_segment() {
        let token = "0123456789abcdef0123456789abcdef";
        assert_eq!(
            split_request(&format!("/{token}/page.html")),
            Some((token.to_owned(), "page.html".to_owned()))
        );
        assert!(split_request("/not-hex/page.html").is_none());
        assert!(split_request(&format!("/{token}")).is_none());
        assert!(split_request(&format!("/{token}/page%20one.html"))
            .is_some_and(|(_, relative)| relative == "page one.html"));
        assert!(split_request(&format!("/{token}/bad%ZZ.html")).is_none());
    }

    #[test]
    fn serves_relative_assets_inside_the_page_folder() {
        let root = scratch("assets");
        std::fs::create_dir_all(root.join("assets")).unwrap();
        std::fs::write(root.join("assets/app.css"), "body{}").unwrap();
        std::fs::write(root.join("page.html"), "<html></html>").unwrap();
        let root = std::fs::canonicalize(root).unwrap();

        assert_eq!(
            resolve_asset(&root, "assets/app.css"),
            Some(root.join("assets/app.css"))
        );
        assert_eq!(
            resolve_asset(&root, "./assets//app.css"),
            Some(root.join("assets/app.css"))
        );
        assert!(resolve_asset(&root, "missing.css").is_none());
        assert!(resolve_asset(&root, "").is_none());
        assert!(resolve_asset(&root, "/etc/passwd").is_none());
        assert!(resolve_asset(&root, "../outside.css").is_none());
        assert!(resolve_asset(&root, "assets/../app.css").is_none());
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn keeps_hidden_files_and_folders_out_of_the_page() {
        let root = scratch("hidden");
        std::fs::create_dir_all(root.join(".git")).unwrap();
        std::fs::write(root.join(".git/config"), "secret").unwrap();
        std::fs::write(root.join(".env"), "secret").unwrap();
        let root = std::fs::canonicalize(root).unwrap();

        assert!(resolve_asset(&root, ".git/config").is_none());
        assert!(resolve_asset(&root, ".env").is_none());
        std::fs::remove_dir_all(root).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn refuses_a_symlink_that_leaves_the_page_folder() {
        use std::os::unix::fs::symlink;
        let root = scratch("symlink");
        let outside = scratch("outside");
        std::fs::write(outside.join("secret.css"), "body{}").unwrap();
        symlink(outside.join("secret.css"), root.join("linked.css")).unwrap();
        let root = std::fs::canonicalize(root).unwrap();

        assert!(resolve_asset(&root, "linked.css").is_none());
        std::fs::remove_dir_all(root).unwrap();
        std::fs::remove_dir_all(outside).unwrap();
    }

    #[test]
    fn serves_only_known_asset_types() {
        assert_eq!(
            content_type(Path::new("app.css")),
            Some("text/css; charset=utf-8")
        );
        assert_eq!(
            content_type(Path::new("app.JS")),
            Some("text/javascript; charset=utf-8")
        );
        assert_eq!(content_type(Path::new("icon.woff2")), Some("font/woff2"));
        assert_eq!(content_type(Path::new("main.rs")), None);
        assert_eq!(content_type(Path::new(".env")), None);
        assert_eq!(content_type(Path::new("no-extension")), None);
    }

    /// The app's own CSP decides which schemes a frame may load. A scheme
    /// served correctly but missing there renders a blank pane in the app, so
    /// the policy is pinned next to the scheme it protects.
    #[test]
    fn the_webview_policy_allows_the_preview_scheme() {
        let raw = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/tauri.conf.json"))
            .unwrap();
        let config: serde_json::Value = serde_json::from_str(&raw).unwrap();
        for policy in ["csp", "devCsp"] {
            let value = config["app"]["security"][policy]
                .as_str()
                .unwrap_or_default();
            assert!(
                value.contains(&format!("{SCHEME}: http://{SCHEME}.localhost")),
                "{policy} does not allow the {SCHEME} frame: {value}"
            );
        }
    }

    #[test]
    fn only_html_files_become_a_preview_page() {
        assert!(is_preview_page(Path::new("/repo/page.html")));
        assert!(is_preview_page(Path::new("/repo/Page.HTM")));
        assert!(!is_preview_page(Path::new("/repo/page.txt")));
        assert!(!is_preview_page(Path::new("/repo/page.htmx")));
    }

    #[test]
    fn expires_old_previews_and_touches_live_ones() {
        let previews = FilePreviews::default();
        {
            let mut entries = previews.entries.lock().unwrap();
            entries.insert("old".into(), entry(Instant::now() - Duration::from_secs(1)));
            entries.insert(
                "live".into(),
                entry(Instant::now() + Duration::from_secs(60)),
            );
        }
        assert!(lookup(&previews, "old").is_none());
        assert!(!previews.entries.lock().unwrap().contains_key("old"));
        assert!(lookup(&previews, "live").is_some());
        assert!(lookup(&previews, "missing").is_none());
    }

    #[test]
    fn prunes_expired_entries_and_keeps_the_registry_bounded() {
        let mut entries = HashMap::new();
        entries.insert(
            "expired".into(),
            entry(Instant::now() - Duration::from_secs(1)),
        );
        for index in 0..MAX_PREVIEWS {
            entries.insert(
                format!("live-{index}"),
                entry(Instant::now() + Duration::from_secs(60 + index as u64)),
            );
        }
        prune(&mut entries);

        assert!(!entries.contains_key("expired"));
        assert!(entries.len() < MAX_PREVIEWS);
    }
}
