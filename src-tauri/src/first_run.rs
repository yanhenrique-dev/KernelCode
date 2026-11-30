//! One-time startup work for a normal Linux desktop layout.

use std::path::Path;

const DESKTOP_DIR: &str = "Desktop";
const MARKER: &str = "desktop-folder.created";

/// Create `$HOME/Desktop` on the first launch.
///
/// A minimal account can start without a Desktop directory (headless images, a
/// fresh user, or a desktop that never created one). KernelCode creates the
/// conventional English name once and records the run in its data directory,
/// so deleting the folder later stays the user's choice.
pub(crate) fn ensure_desktop_folder(app: &tauri::AppHandle) {
    let Some(home) = crate::dirs_home() else {
        return;
    };
    let Ok(data_dir) = crate::app_paths::data_dir(app) else {
        return;
    };
    let marker = data_dir.join(MARKER);
    if marker.exists() {
        return;
    }
    if let Err(error) = create_desktop_once(Path::new(&home), &marker) {
        eprintln!("KernelCode: {error}");
    }
}

fn create_desktop_once(home: &Path, marker: &Path) -> Result<(), String> {
    let desktop = home.join(DESKTOP_DIR);
    match std::fs::metadata(&desktop) {
        Ok(metadata) if metadata.is_dir() => {}
        Ok(_) => {
            return Err(format!(
                "{} exists and is not a directory",
                desktop.display()
            ))
        }
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            std::fs::create_dir(&desktop)
                .map_err(|error| format!("could not create {}: {error}", desktop.display()))?;
        }
        Err(error) => return Err(format!("could not inspect {}: {error}", desktop.display())),
    }
    std::fs::write(marker, b"1\n").map_err(|error| {
        format!(
            "could not record the first launch in {}: {error}",
            marker.display()
        )
    })?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "kc-first-run-{name}-{}-{}",
            std::process::id(),
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn creates_the_desktop_folder_and_records_the_run() {
        let root = temp_dir("creates");
        let marker = root.join(MARKER);
        create_desktop_once(&root, &marker).expect("first run");
        assert!(root.join(DESKTOP_DIR).is_dir());
        assert!(marker.is_file());
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn keeps_an_existing_desktop_directory() {
        let root = temp_dir("existing");
        let desktop = root.join(DESKTOP_DIR);
        std::fs::create_dir(&desktop).unwrap();
        std::fs::write(desktop.join("keep.txt"), b"keep").unwrap();
        let marker = root.join(MARKER);
        create_desktop_once(&root, &marker).expect("existing folder");
        assert!(desktop.join("keep.txt").is_file());
        assert!(marker.is_file());
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn a_desktop_file_is_refused_without_recording_the_run() {
        let root = temp_dir("file");
        std::fs::write(root.join(DESKTOP_DIR), b"not a folder").unwrap();
        let marker = root.join(MARKER);
        assert!(create_desktop_once(&root, &marker).is_err());
        assert!(!marker.exists());
        let _ = std::fs::remove_dir_all(root);
    }
}
