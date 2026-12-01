//! Revealing files in the desktop file manager.

use std::process::Command;

use crate::error::AppResult;
use crate::fs::expand_home;

pub(super) fn reveal_path_sync(path: &str) -> AppResult<()> {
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
