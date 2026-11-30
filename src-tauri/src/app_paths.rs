//! Resolves the app data directory and owns the permission helpers for
//! private directories and files.

use std::path::{Path, PathBuf};

use tauri::Manager;

use crate::error::{AppError, AppResult};

pub(crate) fn data_dir(app: &tauri::AppHandle) -> AppResult<PathBuf> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?;
    ensure_private_dir(&dir, true)?;
    Ok(dir)
}

/// Creates an owner-only directory and repairs the mode of one that already
/// exists. App data may be a symlink the user created to another disk, but
/// runtime credential directories pass `allow_symlink = false` so a stale
/// `/tmp` entry cannot redirect the write.
pub(crate) fn ensure_private_dir(path: &Path, allow_symlink: bool) -> AppResult<()> {
    {
        use std::os::unix::fs::{DirBuilderExt, MetadataExt, PermissionsExt};

        let mut builder = std::fs::DirBuilder::new();
        builder.recursive(true).mode(0o700);
        match builder.create(path) {
            Ok(()) => {}
            Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => {}
            Err(error) => {
                return Err(format!("Could not create {}: {error}", path.display()).into())
            }
        }
        let metadata = if allow_symlink {
            std::fs::metadata(path)
        } else {
            std::fs::symlink_metadata(path)
        }
        .map_err(|error| format!("Could not inspect {}: {error}", path.display()))?;
        if !allow_symlink && metadata.file_type().is_symlink() {
            return Err(format!("{} must not be a symbolic link", path.display()).into());
        }
        if !metadata.is_dir() {
            return Err(format!("{} is not a directory", path.display()).into());
        }
        // SAFETY: `geteuid` takes no arguments and returns a scalar; no memory is dereferenced.
        if metadata.uid() != unsafe { libc::geteuid() } {
            return Err(format!("{} is owned by another user", path.display()).into());
        }
        if metadata.permissions().mode() & 0o077 != 0 {
            std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o700))
                .map_err(|error| format!("Could not restrict {}: {error}", path.display()))?;
        }
    }
    Ok(())
}

/// Writes a token or config file with owner-only permissions. The open mode
/// only applies when the file is created, so an existing file with looser bits
/// is repaired after the write.
pub(crate) fn write_private_file(path: &Path, value: &str) -> AppResult<()> {
    {
        use std::io::Write;
        use std::os::unix::fs::{OpenOptionsExt, PermissionsExt};
        let mut options = std::fs::OpenOptions::new();
        options
            .create(true)
            .write(true)
            .truncate(true)
            .mode(0o600)
            // A symlinked config file would redirect both the token write and
            // the permission repair below to an unrelated file.
            .custom_flags(libc::O_NOFOLLOW);
        let mut file = options.open(path).map_err(|error| error.to_string())?;
        file.write_all(value.as_bytes())
            .map_err(|error| error.to_string())?;
        // Repair the handle we just wrote, not whatever the path points at now.
        file.set_permissions(std::fs::Permissions::from_mode(0o600))
            .map_err(|error| AppError::from(error.to_string()))
    }
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;
    use std::os::unix::fs::PermissionsExt;

    fn temp_dir(label: &str) -> PathBuf {
        std::env::temp_dir().join(format!(
            "kernelcode-app-paths-{label}-{}",
            uuid::Uuid::new_v4()
        ))
    }

    #[test]
    fn private_dir_is_created_and_repaired() {
        let root = temp_dir("mode");
        std::fs::create_dir_all(&root).unwrap();
        std::fs::set_permissions(&root, std::fs::Permissions::from_mode(0o755)).unwrap();
        ensure_private_dir(&root, true).unwrap();
        assert_eq!(
            std::fs::metadata(&root).unwrap().permissions().mode() & 0o777,
            0o700
        );
        let nested = root.join("checkpoints");
        ensure_private_dir(&nested, true).unwrap();
        assert_eq!(
            std::fs::metadata(&nested).unwrap().permissions().mode() & 0o777,
            0o700
        );
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn private_dir_rejects_a_symlink_when_asked() {
        let root = temp_dir("symlink");
        let target = root.join("target");
        let link = root.join("link");
        std::fs::create_dir_all(&target).unwrap();
        std::os::unix::fs::symlink(&target, &link).unwrap();
        assert!(ensure_private_dir(&link, false).is_err());
        assert!(ensure_private_dir(&link, true).is_ok());
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn private_file_is_created_and_repaired() {
        let root = temp_dir("file");
        std::fs::create_dir_all(&root).unwrap();
        let path = root.join("token");
        write_private_file(&path, "first").unwrap();
        assert_eq!(
            std::fs::metadata(&path).unwrap().permissions().mode() & 0o777,
            0o600
        );
        std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o644)).unwrap();
        write_private_file(&path, "second").unwrap();
        assert_eq!(
            std::fs::metadata(&path).unwrap().permissions().mode() & 0o777,
            0o600
        );
        assert_eq!(std::fs::read_to_string(&path).unwrap(), "second");
        std::fs::remove_dir_all(root).unwrap();
    }
}
