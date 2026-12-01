//! Per-checkout control credentials published for leads spawned outside
//! KernelCode.

use std::path::{Path, PathBuf};

use serde_json::{json, Value};

use crate::error::{AppError, AppResult};

// A lead agent may exist outside any process KernelCode spawns (for example an
// opencode server started by systemd). Env credentials are injected only at
// spawn time (configure_child), so those leads would never reach the control
// CLI. Instead the app drops a per-checkout credential file keyed by the
// comparison cwd, owner-only, that the CLI reads as a fallback. Files are
// rewritten on each control_enable (token rotates) and removed on disable or
// when the window closes, so a stale file never outlives its grant.
//
// The directory lives under XDG_RUNTIME_DIR when that is a private directory
// owned by this user, with /run/user/<uid> and the temp dir as fallbacks. A
// fixed /tmp path let another user pre-create the directory and receive the
// token; every fallback now rejects symlinks and foreign owners.
#[cfg(unix)]
fn private_runtime_dir(path: &Path) -> bool {
    use std::os::unix::fs::{MetadataExt, PermissionsExt};
    let Ok(metadata) = std::fs::symlink_metadata(path) else {
        return false;
    };
    path.is_absolute()
        && metadata.is_dir()
        && !metadata.file_type().is_symlink()
        // SAFETY: `geteuid` takes no arguments and returns a scalar; no memory is dereferenced.
        && metadata.uid() == unsafe { libc::geteuid() }
        && metadata.permissions().mode() & 0o077 == 0
}

fn control_credential_base() -> PathBuf {
    #[cfg(unix)]
    {
        if let Some(dir) = std::env::var_os("XDG_RUNTIME_DIR")
            .map(PathBuf::from)
            .filter(|dir| private_runtime_dir(dir))
        {
            return dir;
        }
        // SAFETY: `geteuid` takes no arguments and returns a scalar; no memory is dereferenced.
        let run_user = PathBuf::from(format!("/run/user/{}", unsafe { libc::geteuid() }));
        if private_runtime_dir(&run_user) {
            return run_user;
        }
    }
    std::env::temp_dir()
}

pub(super) fn control_credential_dir_in(base: &Path) -> AppResult<PathBuf> {
    let dir = base.join("kernelcode-control");
    crate::app_paths::ensure_private_dir(&dir, false)?;
    Ok(dir)
}

pub(super) fn control_credential_dir() -> AppResult<PathBuf> {
    control_credential_dir_in(&control_credential_base())
}

fn control_credential_file_name(cwd: &str) -> String {
    use sha2::{Digest, Sha256};
    let key: String = Sha256::digest(cwd.as_bytes())
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect();
    format!("{key}.json")
}

pub(super) fn control_credential_path(cwd: &str) -> Option<PathBuf> {
    Some(
        control_credential_dir()
            .ok()?
            .join(control_credential_file_name(cwd)),
    )
}

pub(super) fn write_control_credential(cwd: &str, endpoint: &str, token: &str) -> AppResult<()> {
    let dir = control_credential_dir()?;
    let path = dir.join(control_credential_file_name(cwd));
    let payload = json!({
        "cwd": cwd,
        "endpoint": endpoint,
        "token": token,
    });
    // Write a sibling and rename it over the target: a reader never sees a
    // half-written token, and rename replaces a planted symlink instead of
    // following it. create_new refuses to reuse an existing temp entry.
    let tmp = dir.join(format!(".{}.tmp", uuid::Uuid::new_v4().simple()));
    let result = (|| -> AppResult<()> {
        use std::io::Write;
        let mut options = std::fs::OpenOptions::new();
        options.write(true).create_new(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            options.mode(0o600);
        }
        let mut file = options.open(&tmp).map_err(|e| e.to_string())?;
        file.write_all(payload.to_string().as_bytes())
            .map_err(|e| e.to_string())?;
        drop(file);
        std::fs::rename(&tmp, &path).map_err(|e| AppError::from(e.to_string()))
    })();
    if result.is_err() {
        let _ = std::fs::remove_file(&tmp);
    }
    result
}

fn read_private_file(path: &Path) -> Option<String> {
    use std::io::Read;
    use std::os::unix::fs::{MetadataExt, OpenOptionsExt};
    let mut file = std::fs::OpenOptions::new()
        .read(true)
        .custom_flags(libc::O_NOFOLLOW | libc::O_NONBLOCK)
        .open(path)
        .ok()?;
    let metadata = file.metadata().ok()?;
    // SAFETY: `geteuid` takes no arguments and returns a scalar; no memory is dereferenced.
    if !metadata.is_file() || metadata.uid() != unsafe { libc::geteuid() } {
        return None;
    }
    let mut text = String::new();
    file.read_to_string(&mut text).ok()?;
    Some(text)
}

/// Reads the fallback credential for a checkout. Returns `(endpoint, token)`
/// only when the stored cwd matches, so a renamed checkout cannot reuse a
/// grant written for the old path.
pub(crate) fn read_control_credential(cwd: &str) -> Option<(String, String)> {
    let text = read_private_file(&control_credential_path(cwd)?)?;
    let value: Value = serde_json::from_str(&text).ok()?;
    let endpoint = value.get("endpoint")?.as_str()?.to_string();
    let token = value.get("token")?.as_str()?.to_string();
    let stored = value.get("cwd")?.as_str()?.to_string();
    (stored == cwd).then_some((endpoint, token))
}

pub(super) fn remove_control_credential(cwd: &str) {
    if let Some(path) = control_credential_path(cwd) {
        let _ = std::fs::remove_file(path);
    }
}
