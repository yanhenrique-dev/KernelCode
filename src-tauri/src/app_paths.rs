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

/// Writes a token or config file with owner-only permissions.
///
/// The value goes to a unique temporary file in the target directory, is
/// flushed with `sync_all`, and is then renamed over `path`. A crash, a full
/// disk or a concurrent writer therefore leaves either the previous contents or
/// one complete new value, never an empty or interleaved file. Concurrent
/// writers keep last-writer-wins, but the last writer is always a complete
/// value because only the rename publishes it.
pub(crate) fn write_private_file(path: &Path, value: &str) -> AppResult<()> {
    // The rename below would replace a symlink instead of writing through it,
    // but callers still rely on the explicit refusal (and a linked target must
    // not have its mode repaired).
    if std::fs::symlink_metadata(path)
        .map(|metadata| metadata.file_type().is_symlink())
        .unwrap_or(false)
    {
        return Err(format!("Refusing to write a symlinked file: {}", path.display()).into());
    }

    let parent = path.parent().ok_or("Invalid private file path")?;
    let name = path.file_name().ok_or("Invalid private file path")?;
    let mut temporary_name = std::ffi::OsString::from(".");
    temporary_name.push(name);
    temporary_name.push(format!(".{}.tmp", uuid::Uuid::new_v4()));
    let temporary = parent.join(temporary_name);

    let result = write_and_rename(&temporary, path, value.as_bytes());
    if result.is_err() {
        // A failed write, sync or rename must leave the old file in place and
        // must not accumulate temporary files. Removing a missing temp is fine.
        let _ = std::fs::remove_file(&temporary);
    }
    result.map_err(AppError::from)
}

/// Writes `value` to `temporary` and publishes it at `path` with one rename.
fn write_and_rename(temporary: &Path, path: &Path, value: &[u8]) -> std::io::Result<()> {
    use std::io::Write;
    use std::os::unix::fs::{OpenOptionsExt, PermissionsExt};

    let mut options = std::fs::OpenOptions::new();
    // `create_new` also refuses a pre-existing symlink at the temp path.
    options.write(true).create_new(true).mode(0o600);
    let mut file = options.open(temporary)?;
    // The creation mode is filtered by umask; pin the exact bits on the
    // descriptor that will become the destination.
    file.set_permissions(std::fs::Permissions::from_mode(0o600))?;
    file.write_all(value)?;
    file.sync_all()?;
    drop(file);
    std::fs::rename(temporary, path)?;

    // The rename is atomic for readers, but the new directory entry still
    // needs a sync to survive a power loss. Best effort: some filesystems
    // refuse to open or sync a directory and the value is already published.
    if let Some(parent) = path.parent() {
        if let Ok(directory) = std::fs::File::open(parent) {
            let _ = directory.sync_all();
        }
    }
    Ok(())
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
        assert_eq!(std::fs::read_to_string(&path).unwrap(), "first");
        std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o644)).unwrap();
        write_private_file(&path, "second").unwrap();
        assert_eq!(
            std::fs::metadata(&path).unwrap().permissions().mode() & 0o777,
            0o600
        );
        assert_eq!(std::fs::read_to_string(&path).unwrap(), "second");
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn concurrent_writes_never_expose_a_partial_file() {
        use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
        use std::sync::Arc;

        let root = temp_dir("concurrent");
        std::fs::create_dir_all(&root).unwrap();
        let path = root.join("token");
        let small = format!("{}-small", "a".repeat(64 * 1024));
        let large = format!("{}-large", "b".repeat(512 * 1024));
        write_private_file(&path, &small).unwrap();

        let running = Arc::new(AtomicBool::new(true));
        let reads = Arc::new(AtomicUsize::new(0));
        let reader = {
            let running = Arc::clone(&running);
            let reads = Arc::clone(&reads);
            let path = path.clone();
            let small = small.clone();
            let large = large.clone();
            std::thread::spawn(move || {
                while running.load(Ordering::Relaxed) {
                    let observed = std::fs::read_to_string(&path).expect("read token");
                    assert!(
                        observed == small || observed == large,
                        "observed a partial file of {} bytes",
                        observed.len()
                    );
                    reads.fetch_add(1, Ordering::Relaxed);
                }
            })
        };

        let writers: Vec<_> = [small.clone(), large.clone()]
            .into_iter()
            .map(|value| {
                let path = path.clone();
                std::thread::spawn(move || {
                    for _ in 0..32 {
                        write_private_file(&path, &value).unwrap();
                    }
                })
            })
            .collect();
        for writer in writers {
            writer.join().unwrap();
        }
        running.store(false, Ordering::Relaxed);
        reader.join().unwrap();

        let final_value = std::fs::read_to_string(&path).unwrap();
        assert!(final_value == small || final_value == large);
        assert!(reads.load(Ordering::Relaxed) > 0);
        // Writers did not leave their temporary files behind.
        assert_eq!(std::fs::read_dir(&root).unwrap().count(), 1);
        assert_eq!(
            std::fs::metadata(&path).unwrap().permissions().mode() & 0o777,
            0o600
        );
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn failed_write_preserves_the_previous_file() {
        let root = temp_dir("failure");
        std::fs::create_dir_all(&root).unwrap();
        // The temporary name adds a prefix, a UUID and a suffix to the target
        // name, so a 250-byte name can never fit in NAME_MAX (255). The write
        // must fail before touching the existing file.
        let path = root.join("n".repeat(250));
        std::fs::write(&path, "old").unwrap();
        std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600)).unwrap();

        let result = write_private_file(&path, &"new".repeat(1024));

        assert!(result.is_err(), "an impossible temporary name must fail");
        assert_eq!(std::fs::read_to_string(&path).unwrap(), "old");
        assert_eq!(
            std::fs::metadata(&path).unwrap().permissions().mode() & 0o777,
            0o600
        );
        // The failed attempt did not leave a temporary file behind.
        assert_eq!(std::fs::read_dir(&root).unwrap().count(), 1);
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn failed_rename_removes_the_temporary_file() {
        let root = temp_dir("rename-failure");
        std::fs::create_dir_all(&root).unwrap();
        let path = root.join("token");
        std::fs::create_dir(&path).unwrap();

        assert!(write_private_file(&path, "value").is_err());
        assert!(path.is_dir());
        assert_eq!(std::fs::read_dir(&root).unwrap().count(), 1);
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn private_file_rejects_a_symlink_destination() {
        let root = temp_dir("file-symlink");
        std::fs::create_dir_all(&root).unwrap();
        let target = root.join("outside");
        std::fs::write(&target, "outside").unwrap();
        std::fs::set_permissions(&target, std::fs::Permissions::from_mode(0o644)).unwrap();
        let link = root.join("token");
        std::os::unix::fs::symlink(&target, &link).unwrap();

        assert!(write_private_file(&link, "secret").is_err());
        assert!(std::fs::symlink_metadata(&link)
            .unwrap()
            .file_type()
            .is_symlink());
        assert_eq!(std::fs::read_to_string(&target).unwrap(), "outside");
        assert_eq!(
            std::fs::metadata(&target).unwrap().permissions().mode() & 0o777,
            0o644
        );
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn private_file_rejects_a_dangling_symlink_destination() {
        let root = temp_dir("file-dangling-symlink");
        std::fs::create_dir_all(&root).unwrap();
        let link = root.join("token");
        std::os::unix::fs::symlink(root.join("missing"), &link).unwrap();

        assert!(write_private_file(&link, "secret").is_err());
        assert!(std::fs::symlink_metadata(&link)
            .unwrap()
            .file_type()
            .is_symlink());
        std::fs::remove_dir_all(root).unwrap();
    }
}
