//! One-shot cleanup for the OpenCode plugins bundled before 0.21.
//!
//! Older builds installed `kernelcode-quality` and `kernelcode-sandbox` under
//! `<config>/plugins/`. The feature is gone, but OpenCode auto-discovers the
//! directories, so an upgrade that only deleted the installer would leave an
//! orphaned sandbox wrapping commands. The app owns those directories, and
//! every managed copy starts with a version header; a directory without it is
//! left alone because it may be a user plugin with the same name.

use std::path::Path;

use tauri::AppHandle;

const MANAGED_PLUGINS: [(&str, &str); 2] = [
    ("kernelcode-quality", "// kernelcode-quality-plugin:"),
    ("kernelcode-sandbox", "// kernelcode-sandbox-plugin:"),
];
const SANDBOX_ROOTS_FILE: &str = "opencode-sandbox.json";

fn is_managed(dir: &Path, header: &str) -> bool {
    std::fs::read_to_string(dir.join("index.js"))
        .map(|text| {
            text.lines()
                .next()
                .is_some_and(|line| line.starts_with(header))
        })
        .unwrap_or(false)
}

pub(crate) fn remove_legacy_plugins(app: &AppHandle) {
    let config_dir = crate::opencode_paths::opencode_config_dir();
    for (name, header) in MANAGED_PLUGINS {
        let dir = config_dir.join("plugins").join(name);
        if is_managed(&dir, header) {
            let _ = std::fs::remove_dir_all(&dir);
        }
    }
    // The sandbox plugin read its roots from this sidecar; delete it so a
    // stale file cannot keep a removed mode alive.
    if let Ok(dir) = crate::app_paths::data_dir(app) {
        let _ = std::fs::remove_file(dir.join(SANDBOX_ROOTS_FILE));
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_dir() -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        std::env::temp_dir().join(format!(
            "kernelcode-legacy-plugins-{}-{nanos}",
            std::process::id()
        ))
    }

    #[test]
    fn recognizes_only_managed_directories() {
        let dir = temp_dir();
        let managed = dir.join("managed");
        let foreign = dir.join("foreign");
        std::fs::create_dir_all(&managed).unwrap();
        std::fs::create_dir_all(&foreign).unwrap();
        std::fs::write(
            managed.join("index.js"),
            "// kernelcode-sandbox-plugin:1\nexport {}\n",
        )
        .unwrap();
        std::fs::write(foreign.join("index.js"), "export {}\n").unwrap();

        assert!(is_managed(&managed, "// kernelcode-sandbox-plugin:"));
        assert!(!is_managed(&foreign, "// kernelcode-sandbox-plugin:"));
        assert!(!is_managed(
            &dir.join("missing"),
            "// kernelcode-quality-plugin:"
        ));

        let _ = std::fs::remove_dir_all(&dir);
    }
}
