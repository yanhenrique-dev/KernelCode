//! Token checks, namespace guards and project-relative path validation.

use std::path::{Component, Path, PathBuf};

use crate::error::AppResult;

use super::model::{Grant, Inner};

pub(super) const APP_TURN_INACTIVE: &str = "KernelCode app access is inactive. Use /operator once in this thread to enable it, then call the CLI during an active agent turn. Retrying this request now will not enable access.";

/// The only actions a notes-only token may ever perform. Also enforced here,
/// server side, so a modified CLI cannot escalate the grant.
pub(crate) const NOTES_ACTIONS: [&str; 2] = ["notes.list", "notes.read"];

pub(super) fn paths_overlap(a: &str, b: &str) -> bool {
    a == b || a.starts_with(&format!("{b}/")) || b.starts_with(&format!("{a}/"))
}

pub(crate) fn comparison_path(path: &Path) -> String {
    path.to_string_lossy().into_owned()
}

/// Token comparisons must not short-circuit on the first differing byte: a
/// local attacker who can open the loopback socket could otherwise recover a
/// grant token one byte at a time by measuring the response. Grant tokens are
/// fixed-length (two UUIDs), so the length check leaks nothing useful.
pub(super) fn token_eq(stored: &str, presented: &str) -> bool {
    let stored = stored.as_bytes();
    let presented = presented.as_bytes();
    if stored.len() != presented.len() {
        return false;
    }
    let mut diff = 0_u8;
    for (left, right) in stored.iter().zip(presented) {
        diff |= *left ^ *right;
    }
    diff == 0
}

pub(super) fn request_grant(host: &Inner, namespace: &str, token: &str) -> AppResult<Grant> {
    let grant = match namespace {
        "control" => host
            .grants
            .values()
            .find(|grant| token_eq(&grant.token, token)),
        "app" => host
            .app_grants
            .values()
            .find(|grant| token_eq(&grant.token, token)),
        "notes" => host
            .notes_grants
            .values()
            .find(|grant| token_eq(&grant.token, token)),
        _ => return Err("Unknown control namespace".into()),
    }
    .cloned()
    .ok_or("Connection revoked or unauthorized")?;
    if namespace == "app"
        && (host.grants.contains_key(&grant.session)
            || host.workers.contains_key(&grant.session)
            || !host
                .active
                .get(&grant.session)
                .is_some_and(|turn| turn.window == grant.window && turn.app_allowed))
    {
        return Err(APP_TURN_INACTIVE.into());
    }
    Ok(grant)
}

pub(super) fn action_allowed(namespace: &str, action: &str) -> bool {
    namespace != "notes" || NOTES_ACTIONS.contains(&action)
}

pub(super) fn resolve_scope(root: &Path, value: &str) -> AppResult<String> {
    let path = Path::new(value);
    if value.is_empty()
        || path.is_absolute()
        || path
            .components()
            .any(|c| matches!(c, Component::ParentDir | Component::Prefix(_)))
    {
        return Err("Write scopes must be project-relative paths without '..'".into());
    }
    // Normalize redundant and trailing separators: `lstat("link/")` follows the
    // link, which would hide a dangling symlink from the check below.
    let path: PathBuf = path.components().collect();
    let root = std::fs::canonicalize(root).map_err(|e| e.to_string())?;
    let mut existing = root.join(path);
    let mut missing = Vec::new();
    while !existing.exists() {
        // `exists` follows symlinks, so a dangling link looks like a missing
        // component. Treating it as new would let a later write follow the link
        // outside the checkout.
        if std::fs::symlink_metadata(&existing).is_ok() {
            return Err("Write scope contains a dangling symlink".into());
        }
        missing.push(existing.file_name().ok_or("Invalid scope")?.to_os_string());
        if !existing.pop() {
            return Err("Invalid scope".into());
        }
    }
    existing = std::fs::canonicalize(existing).map_err(|e| e.to_string())?;
    if !existing.starts_with(&root) {
        return Err("Write scope points outside the project".into());
    }
    for part in missing.into_iter().rev() {
        existing.push(part);
    }
    Ok(comparison_path(&existing))
}
