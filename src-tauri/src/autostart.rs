//! Start KernelCode with the desktop session.
//!
//! Writes the XDG autostart entry that every Linux desktop reads at login
//! (`$XDG_CONFIG_HOME/autostart`). It is the same mechanism as the desktop
//! file in the applications menu, so it works on KDE, GNOME and the smaller
//! environments without pulling in a plugin.

use std::path::{Path, PathBuf};

use crate::desktop_integration::{quote_exec, APP_NAME, ICON_NAME};
use crate::error::AppResult;
use serde::Serialize;

const FILE_NAME: &str = "com.kernelcode.desktop";
const COMMENT: &str = "Desktop GUI for OpenCode sessions";
const MINIMIZED_FLAG: &str = "--minimized";
const ENABLED_LINE: &str = "X-GNOME-Autostart-enabled=true";

fn autostart_dir() -> Option<PathBuf> {
    if let Some(path) = std::env::var_os("XDG_CONFIG_HOME") {
        let path = PathBuf::from(path);
        if path.is_absolute() {
            return Some(path.join("autostart"));
        }
    }
    std::env::var_os("HOME").map(|home| PathBuf::from(home).join(".config/autostart"))
}

/// The file that starts this build again.
///
/// Inside an AppImage `current_exe` points at the mounted copy under /tmp;
/// `$APPIMAGE` is the file the user actually launched.
fn launch_command() -> Option<String> {
    if let Some(appimage) = std::env::var_os("APPIMAGE") {
        let path = appimage.to_string_lossy().into_owned();
        if !path.is_empty() {
            return Some(path);
        }
    }
    std::env::current_exe()
        .ok()
        .map(|path| path.to_string_lossy().into_owned())
}

fn entry_text(exec: &str, minimized: bool) -> String {
    let exec = if minimized {
        format!("{exec} {MINIMIZED_FLAG}")
    } else {
        exec.to_string()
    };
    format!(
        "[Desktop Entry]\n\
         Type=Application\n\
         Name={APP_NAME}\n\
         Comment={COMMENT}\n\
         Exec={exec}\n\
         Icon={ICON_NAME}\n\
         Terminal=false\n\
         StartupNotify=false\n\
         {ENABLED_LINE}\n"
    )
}

fn exec_lines(dir: &Path) -> Vec<String> {
    std::fs::read_to_string(dir.join(FILE_NAME))
        .map(|text| {
            text.lines()
                .filter_map(|line| line.strip_prefix("Exec=").map(str::to_string))
                .collect()
        })
        .unwrap_or_default()
}

/// Last boolean value of `key` in a desktop entry. Keys and values are
/// compared case-insensitively because desktops accept both spellings.
fn boolean_flag(text: &str, key: &str) -> Option<bool> {
    let mut value = None;
    for line in text.lines() {
        let Some((name, raw)) = line.split_once('=') else {
            continue;
        };
        if !name.trim().eq_ignore_ascii_case(key) {
            continue;
        }
        let raw = raw.trim();
        if raw.eq_ignore_ascii_case("true") {
            value = Some(true);
        } else if raw.eq_ignore_ascii_case("false") {
            value = Some(false);
        }
    }
    value
}

/// The user switched the entry off: either with the generic `Hidden` key or
/// with GNOME's `X-GNOME-Autostart-enabled` key. No amount of moving the
/// AppImage may turn it back on.
fn disabled_by_user(text: &str) -> bool {
    boolean_flag(text, "Hidden") == Some(true)
        || boolean_flag(text, "X-GNOME-Autostart-enabled") == Some(false)
}

fn enabled_in(dir: &Path, exec: &str) -> bool {
    let Some(quoted) = quote_exec(exec) else {
        return false;
    };
    let plain = format!("Exec={quoted}");
    std::fs::read_to_string(dir.join(FILE_NAME))
        .map(|text| {
            !disabled_by_user(&text)
                && text
                    .lines()
                    .any(|line| line == plain || line == format!("{plain} {MINIMIZED_FLAG}"))
        })
        .unwrap_or(false)
}

fn minimized_in(dir: &Path, exec: &str) -> bool {
    let Some(quoted) = quote_exec(exec) else {
        return false;
    };
    exec_lines(dir)
        .iter()
        .any(|line| line == &format!("{quoted} {MINIMIZED_FLAG}"))
}

// Write beside the target and rename so a crash cannot leave a half file
// that the login session would try to run. The temp name is unique and
// created with create_new, so a planted symlink cannot redirect the write.
fn write_atomic(dir: &Path, path: &Path, contents: &str) -> std::io::Result<()> {
    std::fs::create_dir_all(dir)?;
    let temporary = dir.join(format!(
        ".{FILE_NAME}.{}.tmp",
        uuid::Uuid::new_v4().simple()
    ));
    let result = (|| -> std::io::Result<()> {
        use std::io::Write;
        let mut options = std::fs::OpenOptions::new();
        options.write(true).create_new(true);
        let mut file = options.open(&temporary)?;
        file.write_all(contents.as_bytes())?;
        drop(file);
        std::fs::rename(&temporary, path)
    })();
    if result.is_err() {
        let _ = std::fs::remove_file(&temporary);
    }
    result
}

fn set_in(dir: &Path, exec: &str, enabled: bool, minimized: bool) -> std::io::Result<()> {
    let path = dir.join(FILE_NAME);
    if !enabled {
        return match std::fs::remove_file(&path) {
            Ok(()) => Ok(()),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
            Err(error) => Err(error),
        };
    }
    let quoted = quote_exec(exec)
        .ok_or_else(|| std::io::Error::new(std::io::ErrorKind::InvalidInput, "bad exec path"))?;
    // An explicit enable wins over a previous user disable: regenerate the
    // entry, which drops `Hidden` and writes the enabled flag back.
    write_atomic(dir, &path, &entry_text(&quoted, minimized))
}

/// Replace the first `Exec=` line, keeping every other line exactly as it is
/// (including `Hidden`/`X-GNOME-Autostart-enabled` and line endings).
fn replace_exec_line(text: &str, exec: &str, minimized: bool) -> String {
    let replacement = if minimized {
        format!("Exec={exec} {MINIMIZED_FLAG}")
    } else {
        format!("Exec={exec}")
    };
    let mut replaced = false;
    let mut updated = String::with_capacity(text.len());
    for line in text.split_inclusive('\n') {
        let (content, ending) = if let Some(content) = line.strip_suffix("\r\n") {
            (content, "\r\n")
        } else if let Some(content) = line.strip_suffix('\n') {
            (content, "\n")
        } else {
            (line, "")
        };
        if !replaced && content.starts_with("Exec=") {
            updated.push_str(&replacement);
            replaced = true;
        } else {
            updated.push_str(content);
        }
        updated.push_str(ending);
    }
    updated
}

/// Rewrites our entry when this build moved. The minimized choice and the
/// user's enable/disable flags are read from the existing file; an entry that
/// is already current, disabled by the user, or absent is left untouched.
#[cfg(target_os = "linux")]
fn refresh_in(dir: &Path, exec: &str) -> std::io::Result<bool> {
    let path = dir.join(FILE_NAME);
    let Ok(text) = std::fs::read_to_string(&path) else {
        return Ok(false);
    };
    if enabled_in(dir, exec) || disabled_by_user(&text) {
        return Ok(false);
    }
    let quoted = quote_exec(exec)
        .ok_or_else(|| std::io::Error::new(std::io::ErrorKind::InvalidInput, "bad exec path"))?;
    let minimized = exec_lines(dir)
        .iter()
        .any(|line| line.trim_end().ends_with(MINIMIZED_FLAG));
    let updated = replace_exec_line(&text, &quoted, minimized);
    if updated == text {
        return Ok(false);
    }
    write_atomic(dir, &path, &updated)?;
    Ok(true)
}

/// Startup refresh on Linux. A moved AppImage leaves the XDG entry pointing at
/// the old executable, which makes autostart look switched off even though the
/// user never disabled it.
#[cfg(target_os = "linux")]
pub(crate) fn init() {
    if let (Some(dir), Some(exec)) = (autostart_dir(), launch_command()) {
        if let Err(error) = refresh_in(&dir, &exec) {
            eprintln!("KernelCode: could not refresh the autostart entry: {error}");
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AutostartStatus {
    enabled: bool,
    minimized: bool,
}

#[tauri::command]
pub fn autostart_status() -> AutostartStatus {
    match (autostart_dir(), launch_command()) {
        (Some(dir), Some(exec)) => AutostartStatus {
            enabled: enabled_in(&dir, &exec),
            minimized: minimized_in(&dir, &exec),
        },
        _ => AutostartStatus {
            enabled: false,
            minimized: false,
        },
    }
}

#[tauri::command]
pub fn autostart_set(enabled: bool, minimized: bool) -> AppResult<()> {
    let (Some(dir), Some(exec)) = (autostart_dir(), launch_command()) else {
        return Err("The autostart directory is unavailable".into());
    };
    set_in(&dir, &exec, enabled, minimized).map_err(|error| error.to_string().into())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "kernelcode-autostart-{name}-{}",
            std::process::id()
        ));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn writes_an_entry_that_starts_the_same_file() {
        let dir = temp_dir("write");
        set_in(&dir, "/opt/KernelCode.AppImage", true, false).unwrap();
        let text = std::fs::read_to_string(dir.join(FILE_NAME)).unwrap();
        assert!(text.starts_with("[Desktop Entry]\n"));
        assert!(text.contains("Type=Application\n"));
        assert!(text.contains("Exec=\"/opt/KernelCode.AppImage\"\n"));
        assert!(text.contains("X-GNOME-Autostart-enabled=true\n"));
        assert!(enabled_in(&dir, "/opt/KernelCode.AppImage"));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn reports_disabled_when_the_program_moved() {
        let dir = temp_dir("moved");
        set_in(&dir, "/old/KernelCode.AppImage", true, false).unwrap();
        assert!(!enabled_in(&dir, "/new/KernelCode.AppImage"));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn removing_the_entry_is_idempotent() {
        let dir = temp_dir("remove");
        set_in(&dir, "/opt/KernelCode.AppImage", true, false).unwrap();
        set_in(&dir, "/opt/KernelCode.AppImage", false, false).unwrap();
        assert!(!dir.join(FILE_NAME).exists());
        set_in(&dir, "/opt/KernelCode.AppImage", false, false).unwrap();
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn writes_the_minimized_flag_and_reads_it_back() {
        let dir = temp_dir("minimized");
        set_in(&dir, "/opt/KernelCode.AppImage", true, true).unwrap();
        let text = std::fs::read_to_string(dir.join(FILE_NAME)).unwrap();
        assert!(text.contains("Exec=\"/opt/KernelCode.AppImage\" --minimized\n"));
        assert!(text.contains(COMMENT));
        assert!(enabled_in(&dir, "/opt/KernelCode.AppImage"));
        assert!(minimized_in(&dir, "/opt/KernelCode.AppImage"));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn quotes_paths_with_spaces_and_percent_signs() {
        let dir = temp_dir("spaces");
        set_in(&dir, "/home/u/My Apps/100%.AppImage", true, false).unwrap();
        let text = std::fs::read_to_string(dir.join(FILE_NAME)).unwrap();
        assert!(text.contains("Exec=\"/home/u/My Apps/100%%.AppImage\""));
        assert!(enabled_in(&dir, "/home/u/My Apps/100%.AppImage"));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn refreshes_a_moved_entry_and_keeps_it_minimized() {
        let dir = temp_dir("refresh");
        set_in(&dir, "/old/KernelCode.AppImage", true, true).unwrap();
        assert!(refresh_in(&dir, "/new/KernelCode.AppImage").unwrap());
        assert!(enabled_in(&dir, "/new/KernelCode.AppImage"));
        assert!(minimized_in(&dir, "/new/KernelCode.AppImage"));
        let text = std::fs::read_to_string(dir.join(FILE_NAME)).unwrap();
        assert!(!text.contains("/old/KernelCode.AppImage"));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn refresh_leaves_a_current_entry_alone() {
        let dir = temp_dir("refresh-current");
        set_in(&dir, "/opt/KernelCode.AppImage", true, false).unwrap();
        let before = std::fs::read_to_string(dir.join(FILE_NAME)).unwrap();
        assert!(!refresh_in(&dir, "/opt/KernelCode.AppImage").unwrap());
        assert_eq!(
            std::fs::read_to_string(dir.join(FILE_NAME)).unwrap(),
            before
        );
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn refresh_does_not_turn_autostart_back_on() {
        let dir = temp_dir("refresh-off");
        assert!(!refresh_in(&dir, "/opt/KernelCode.AppImage").unwrap());
        assert!(!dir.join(FILE_NAME).exists());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn refresh_keeps_a_hidden_entry_disabled() {
        let dir = temp_dir("refresh-hidden");
        let before = "[Desktop Entry]\n\
                      Type=Application\n\
                      Name=KernelCode\n\
                      Exec=\"/old/KernelCode.AppImage\"\n\
                      X-GNOME-Autostart-enabled=true\n\
                      Hidden=true\n";
        std::fs::write(dir.join(FILE_NAME), before).unwrap();
        assert!(!refresh_in(&dir, "/new/KernelCode.AppImage").unwrap());
        assert_eq!(
            std::fs::read_to_string(dir.join(FILE_NAME)).unwrap(),
            before
        );
        assert!(!enabled_in(&dir, "/old/KernelCode.AppImage"));
        assert!(!enabled_in(&dir, "/new/KernelCode.AppImage"));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn refresh_keeps_an_x_gnome_disabled_entry_disabled() {
        let dir = temp_dir("refresh-x-gnome-off");
        let before = "[Desktop Entry]\n\
                      Type=Application\n\
                      Name=KernelCode\n\
                      Exec=\"/old/KernelCode.AppImage\"\n\
                      X-GNOME-Autostart-enabled=false\n";
        std::fs::write(dir.join(FILE_NAME), before).unwrap();
        assert!(!refresh_in(&dir, "/new/KernelCode.AppImage").unwrap());
        assert_eq!(
            std::fs::read_to_string(dir.join(FILE_NAME)).unwrap(),
            before
        );
        assert!(!enabled_in(&dir, "/old/KernelCode.AppImage"));
        assert!(!enabled_in(&dir, "/new/KernelCode.AppImage"));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn refresh_updates_an_entry_without_disabling_flags() {
        let dir = temp_dir("refresh-no-flags");
        std::fs::write(
            dir.join(FILE_NAME),
            "[Desktop Entry]\n\
             Type=Application\n\
             Name=KernelCode\n\
             Exec=\"/old/KernelCode.AppImage\"\n",
        )
        .unwrap();
        assert!(refresh_in(&dir, "/new/KernelCode.AppImage").unwrap());
        let text = std::fs::read_to_string(dir.join(FILE_NAME)).unwrap();
        assert!(!text.contains("/old/KernelCode.AppImage"));
        assert!(text.contains("Exec=\"/new/KernelCode.AppImage\"\n"));
        assert!(enabled_in(&dir, "/new/KernelCode.AppImage"));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn refresh_preserves_non_disabling_flags() {
        let dir = temp_dir("refresh-preserve-flags");
        std::fs::write(
            dir.join(FILE_NAME),
            "[Desktop Entry]\n\
             Type=Application\n\
             Name=KernelCode\n\
             Exec=\"/old/KernelCode.AppImage\"\n\
             X-GNOME-Autostart-enabled=true\n\
             Hidden=false\n",
        )
        .unwrap();
        assert!(refresh_in(&dir, "/new/KernelCode.AppImage").unwrap());
        let text = std::fs::read_to_string(dir.join(FILE_NAME)).unwrap();
        assert!(text.contains("Exec=\"/new/KernelCode.AppImage\"\n"));
        assert!(text.contains("X-GNOME-Autostart-enabled=true\n"));
        assert!(text.contains("Hidden=false\n"));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn disabling_flags_are_case_insensitive() {
        let dir = temp_dir("flags-case");
        std::fs::write(
            dir.join(FILE_NAME),
            "[Desktop Entry]\n\
             Type=Application\n\
             Name=KernelCode\n\
             Exec=\"/old/KernelCode.AppImage\"\n\
             hidden=TRUE\n\
             x-gnome-autostart-enabled=FALSE\n",
        )
        .unwrap();
        assert!(!enabled_in(&dir, "/old/KernelCode.AppImage"));
        assert!(!refresh_in(&dir, "/new/KernelCode.AppImage").unwrap());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn enabling_clears_hidden_and_writes_the_enabled_flag() {
        let dir = temp_dir("enable-clears-hidden");
        std::fs::write(
            dir.join(FILE_NAME),
            "[Desktop Entry]\n\
             Type=Application\n\
             Name=KernelCode\n\
             Exec=\"/old/KernelCode.AppImage\"\n\
             X-GNOME-Autostart-enabled=false\n\
             Hidden=true\n",
        )
        .unwrap();
        set_in(&dir, "/new/KernelCode.AppImage", true, false).unwrap();
        let text = std::fs::read_to_string(dir.join(FILE_NAME)).unwrap();
        assert!(!text.lines().any(|line| line.starts_with("Hidden=")));
        assert!(text.contains("X-GNOME-Autostart-enabled=true\n"));
        assert!(enabled_in(&dir, "/new/KernelCode.AppImage"));
        let _ = std::fs::remove_dir_all(&dir);
    }
}
