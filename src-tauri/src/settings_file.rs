//! Atomic JSON files for preferences owned by the Rust side.
//!
//! Settings live beside the session database and must survive a crash or two
//! windows writing at once: every write goes to a unique temporary file that is
//! synced and renamed, so readers only ever see a complete document.

use std::io::Write;
use std::path::Path;

use serde::de::DeserializeOwned;
use serde::Serialize;

use crate::error::{AppError, AppResult};

/// The stored document, or the type's default when it is absent or unreadable.
pub(crate) fn read_json<T: DeserializeOwned + Default>(path: &Path) -> T {
    std::fs::read_to_string(path)
        .ok()
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default()
}

/// Write only when the document still matches what the caller read. This is a
/// compare-and-swap at the whole-document level: two windows that loaded the
/// same preferences cannot silently overwrite each other's edits.
pub(crate) fn write_json_if_unchanged<T>(path: &Path, expected: &T, value: &T) -> AppResult<()>
where
    T: Serialize + DeserializeOwned + Default + PartialEq,
{
    if read_json::<T>(path) != *expected {
        return Err(AppError::new(
            "Settings changed in another window. Reload and try again.",
        ));
    }
    write_json_atomic(path, value)
}

/// Write `value` through a unique, synced temporary file and rename it into
/// place. Two concurrent writers can never publish a partially written file.
pub(crate) fn write_json_atomic<T: Serialize>(path: &Path, value: &T) -> AppResult<()> {
    let parent = path.parent().ok_or("Invalid settings path")?;
    std::fs::create_dir_all(parent).map_err(|error| AppError::from(error.to_string()))?;
    let name = path
        .file_name()
        .and_then(|part| part.to_str())
        .unwrap_or("settings.json");
    let temporary = parent.join(format!(
        ".{name}.kernelcode-{}-{}.tmp",
        std::process::id(),
        uuid::Uuid::new_v4()
    ));
    let bytes =
        serde_json::to_vec_pretty(value).map_err(|error| AppError::from(error.to_string()))?;

    let result = (|| -> std::io::Result<()> {
        let mut options = std::fs::OpenOptions::new();
        options.write(true).create_new(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            options.mode(0o600);
        }
        let mut file = options.open(&temporary)?;
        file.write_all(&bytes)?;
        file.sync_all()?;
        std::fs::rename(&temporary, path)?;
        Ok(())
    })();

    if let Err(error) = result {
        let _ = std::fs::remove_file(&temporary);
        return Err(AppError::from(error.to_string()));
    }

    #[cfg(unix)]
    {
        // Make the rename durable too. A directory fsync failure does not
        // invalidate the write that already landed.
        if let Ok(directory) = std::fs::File::open(parent) {
            let _ = directory.sync_all();
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde::{Deserialize, Serialize};
    use std::path::PathBuf;
    use std::time::{SystemTime, UNIX_EPOCH};

    #[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
    struct Prefs {
        enabled: bool,
        count: u32,
    }

    fn temp_dir(tag: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("kernelcode-settings-{tag}-{nanos}"));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn roundtrips_and_leaves_no_temporary_file() {
        let dir = temp_dir("roundtrip");
        let path = dir.join("prefs.json");
        let prefs = Prefs {
            enabled: true,
            count: 3,
        };
        write_json_atomic(&path, &prefs).unwrap();
        assert_eq!(read_json::<Prefs>(&path), prefs);
        let leftovers: Vec<_> = std::fs::read_dir(&dir)
            .unwrap()
            .filter_map(Result::ok)
            .filter(|entry| entry.file_name().to_string_lossy().ends_with(".tmp"))
            .collect();
        assert!(leftovers.is_empty(), "temporary files survived");
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn a_missing_document_reads_as_default() {
        let dir = temp_dir("missing");
        assert_eq!(
            read_json::<Prefs>(&dir.join("absent.json")),
            Prefs::default()
        );
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn concurrent_writes_publish_a_complete_document() {
        let dir = temp_dir("concurrent");
        let path = dir.join("prefs.json");
        let first = Prefs {
            enabled: true,
            count: 1,
        };
        let second = Prefs {
            enabled: false,
            count: 2,
        };
        let a = path.clone();
        let b = path.clone();
        let one = first.clone();
        let two = second.clone();
        let left = std::thread::spawn(move || write_json_atomic(&a, &one));
        let right = std::thread::spawn(move || write_json_atomic(&b, &two));
        left.join().unwrap().unwrap();
        right.join().unwrap().unwrap();
        let read = read_json::<Prefs>(&path);
        assert!(
            read == first || read == second,
            "read a torn document: {read:?}"
        );
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn a_stale_expected_document_is_rejected() {
        let dir = temp_dir("cas");
        let path = dir.join("prefs.json");
        let first = Prefs {
            enabled: true,
            count: 1,
        };
        let second = Prefs {
            enabled: false,
            count: 2,
        };
        write_json_atomic(&path, &first).unwrap();
        assert!(write_json_if_unchanged(&path, &Prefs::default(), &second).is_err());
        assert_eq!(read_json::<Prefs>(&path), first);
        write_json_if_unchanged(&path, &first, &second).unwrap();
        assert_eq!(read_json::<Prefs>(&path), second);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[cfg(unix)]
    #[test]
    fn writes_an_owner_only_file() {
        use std::os::unix::fs::PermissionsExt;
        let dir = temp_dir("mode");
        let path = dir.join("prefs.json");
        write_json_atomic(&path, &Prefs::default()).unwrap();
        let mode = std::fs::metadata(&path).unwrap().permissions().mode() & 0o777;
        assert_eq!(mode, 0o600);
        let _ = std::fs::remove_dir_all(dir);
    }
}
