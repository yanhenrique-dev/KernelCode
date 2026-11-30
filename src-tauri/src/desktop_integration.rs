//! Per-user desktop integration for the AppImage build.
//!
//! KDE resolves the icon on a logind inhibitor by asking KService for
//! `<who>.desktop`, then falling back to a theme icon named after `who`.
//! An AppImage carries its desktop entry and icons inside the squashfs image,
//! so neither lookup sees them. Install a hidden entry and the icon in the
//! user's XDG data directory; the inhibitor's `who` is `KernelCode`, so the
//! entry must be named `KernelCode.desktop`.
//!
//! The .deb already installs these files system-wide, so this only runs when
//! `APPIMAGE` points at an existing file.

use std::ffi::OsStr;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

/// Must match the `who` passed to logind in `power::inhibit`.
pub(crate) const APP_NAME: &str = "KernelCode";
// Bumped when the artwork changes. A new name avoids KDE's per-process
// pixmap cache for user-installed theme icons.
pub(crate) const ICON_NAME: &str = "kernelcode-logo2";
/// A marker that lets later launches update our file without touching an entry
/// owned by a package, AppImageLauncher, or the user.
const MARKER: &str = "X-KernelCode-AppImage=1";

const ENTRY_FILES: [&str; 2] = ["KernelCode.desktop", "com.kernelcode.desktop"];

/// The largest icon is the 2x 128px source. The smaller sizes let KDE pick a
/// sharp bitmap instead of scaling the 256px one down for every surface.
const ICON_256: &[u8] = include_bytes!("../icons/128x128@2x.png");
const ICON_128: &[u8] = include_bytes!("../icons/128x128.png");
const ICON_32: &[u8] = include_bytes!("../icons/32x32.png");

pub(crate) fn init() {
    // A moved AppImage leaves the XDG autostart entry pointing at the old
    // executable; refresh it on the same startup path as the desktop entry.
    crate::autostart::init();
    let Some(appimage) = std::env::var_os("APPIMAGE").map(PathBuf::from) else {
        return;
    };
    if !appimage.is_file() {
        return;
    }
    let Some(data_home) = data_home() else {
        return;
    };
    if install(&data_home, &appimage) {
        refresh_caches(data_home);
    }
}

fn data_home() -> Option<PathBuf> {
    if let Some(path) = std::env::var_os("XDG_DATA_HOME") {
        let path = PathBuf::from(path);
        if path.is_absolute() {
            return Some(path);
        }
    }
    std::env::var_os("HOME").map(|home| PathBuf::from(home).join(".local/share"))
}

fn entry_text(exec: &str, visible: bool) -> String {
    let (categories, generic_name, no_display) = if visible {
        (
            "Development;IDE;",
            "GenericName=AI coding workspace\n",
            "false",
        )
    } else {
        ("Development;", "", "true")
    };
    format!(
        "[Desktop Entry]\n\
         Categories={categories}\n\
         Comment=KernelCode — a desktop GUI for OpenCode sessions on Linux\n\
         Exec={exec} %U\n\
         {generic_name}\
         Icon={ICON_NAME}\n\
         Name={APP_NAME}\n\
         NoDisplay={no_display}\n\
         StartupWMClass=kernelcode\n\
         Terminal=false\n\
         Type=Application\n\
         {MARKER}\n"
    )
}

/// Desktop files allow whitespace around `=` and case-insensitive booleans.
fn is_hidden(text: &str) -> bool {
    text.lines().any(|line| {
        let Some((key, value)) = line.split_once('=') else {
            return false;
        };
        key.trim().eq_ignore_ascii_case("NoDisplay") && value.trim().eq_ignore_ascii_case("true")
    })
}

/// A packaged or externally managed visible entry already puts the app in the
/// menu. In that case our file must stay hidden so the menu has one entry.
fn visible_entry_exists(data_home: &Path, system_entry: bool) -> bool {
    if system_entry {
        return true;
    }
    let applications = data_home.join("applications");
    ENTRY_FILES.iter().any(|name| {
        std::fs::read_to_string(applications.join(name))
            .map(|text| !text.contains(MARKER) && !is_hidden(&text))
            .unwrap_or(false)
    })
}

/// Quote a path for the desktop entry `Exec` key. `%` is a field-code prefix
/// even inside quotes, so a literal percent is doubled.
pub(crate) fn quote_exec(path: &str) -> Option<String> {
    if path.chars().any(|ch| matches!(ch, '\n' | '\r' | '\0')) {
        return None;
    }
    let mut quoted = String::with_capacity(path.len() + 2);
    quoted.push('"');
    for ch in path.chars() {
        match ch {
            '"' | '`' | '$' | '\\' => {
                quoted.push('\\');
                quoted.push(ch);
            }
            '%' => quoted.push_str("%%"),
            _ => quoted.push(ch),
        }
    }
    quoted.push('"');
    Some(quoted)
}

/// Write the integration and report whether any file changed. Existing entries
/// without the marker are left alone; icons are only replaced when we own at
/// least one entry.
fn install(data_home: &Path, appimage: &Path) -> bool {
    install_with_system_entry(data_home, appimage, system_entry_exists())
}

/// A packaged install owns `com.kernelcode.desktop` system-wide. Writing a
/// NoDisplay user entry with that same desktop-file id shadows it, so the
/// application disappears from KDE's menu after the AppImage was used once.
fn system_entry_exists() -> bool {
    let mut dirs = vec![
        PathBuf::from("/usr/local/share/applications"),
        PathBuf::from("/usr/share/applications"),
    ];
    if let Some(value) = std::env::var_os("XDG_DATA_DIRS") {
        for dir in value
            .to_string_lossy()
            .split(':')
            .filter(|part| !part.is_empty())
        {
            dirs.push(PathBuf::from(dir).join("applications"));
        }
    }
    dirs.iter()
        .any(|dir| dir.join("com.kernelcode.desktop").is_file())
}

fn install_with_system_entry(data_home: &Path, appimage: &Path, system_entry: bool) -> bool {
    let Some(exec) = appimage.to_str().and_then(quote_exec) else {
        return false;
    };
    // Only the `KernelCode.desktop` entry may be visible: the desktop-file id
    // `com.kernelcode.desktop` would otherwise add a second menu item.
    let hidden_text = entry_text(&exec, false);
    let visible_text = entry_text(&exec, true);
    let show_in_menu = !visible_entry_exists(data_home, system_entry);
    let applications = data_home.join("applications");
    let mut changed = false;
    let mut owns_entry = false;

    for name in ENTRY_FILES {
        if system_entry && name == "com.kernelcode.desktop" {
            let path = applications.join(name);
            if let Ok(existing) = std::fs::read_to_string(&path) {
                if existing.contains(MARKER) && std::fs::remove_file(&path).is_ok() {
                    changed = true;
                }
            }
            continue;
        }
        let path = applications.join(name);
        let text = if show_in_menu && name == ENTRY_FILES[0] {
            &visible_text
        } else {
            &hidden_text
        };
        match std::fs::read_to_string(&path) {
            Ok(existing) if !existing.contains(MARKER) => continue,
            Ok(existing) if existing == *text => owns_entry = true,
            Ok(_) => {
                if write_atomic(&path, text.as_bytes()).is_ok() {
                    changed = true;
                    owns_entry = true;
                }
            }
            Err(error) if error.kind() == ErrorKind::NotFound => {
                if write_atomic(&path, text.as_bytes()).is_ok() {
                    changed = true;
                    owns_entry = true;
                }
            }
            Err(_) => {}
        }
    }

    for (size, bytes) in [
        ("256x256", ICON_256),
        ("128x128", ICON_128),
        ("32x32", ICON_32),
    ] {
        let path = data_home
            .join("icons")
            .join("hicolor")
            .join(size)
            .join("apps")
            .join(format!("{ICON_NAME}.png"));
        let existing = std::fs::read(&path).ok();
        if existing.as_deref() == Some(bytes) {
            continue;
        }
        if (existing.is_none() || owns_entry) && write_atomic(&path, bytes).is_ok() {
            changed = true;
        }
    }

    changed
}

fn write_atomic(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    let Some(parent) = path.parent() else {
        return Err(std::io::Error::new(
            ErrorKind::InvalidInput,
            "path has no parent",
        ));
    };
    std::fs::create_dir_all(parent)?;
    let file_name = path
        .file_name()
        .map(|name| name.to_string_lossy())
        .unwrap_or_default();
    // A unique, freshly created sibling cannot be a planted symlink; rename
    // still publishes only a complete file.
    let temp = parent.join(format!(
        ".{file_name}.tmp-{}",
        uuid::Uuid::new_v4().simple()
    ));
    let result = (|| -> std::io::Result<()> {
        use std::io::Write;
        let mut options = std::fs::OpenOptions::new();
        options.write(true).create_new(true);
        let mut file = options.open(&temp)?;
        file.write_all(bytes)?;
        drop(file);
        std::fs::rename(&temp, path)
    })();
    if result.is_err() {
        let _ = std::fs::remove_file(&temp);
    }
    result
}

/// `XDG_CURRENT_DESKTOP` is a colon-separated list of names. A match is
/// case-insensitive; keep the pure checker separate from the environment read
/// so it can be tested without touching process-global state.
fn desktop_has(value: &str, desktop: &str) -> bool {
    value
        .split(':')
        .any(|part| part.trim().eq_ignore_ascii_case(desktop))
}

fn current_desktop_has(desktop: &str) -> bool {
    std::env::var("XDG_CURRENT_DESKTOP").is_ok_and(|value| desktop_has(&value, desktop))
}

/// KService and the icon caches do not notice new user files immediately.
/// Rebuild them off the startup path; a missing tool or a failed call is not
/// fatal. On a pure GNOME or KDE session one cache is irrelevant, but the
/// command stays available as a fallback for hybrid or unknown desktops.
fn refresh_caches(data_home: PathBuf) {
    std::thread::spawn(move || {
        let applications = data_home.join("applications");
        run("update-desktop-database", &[applications.as_os_str()]);
        let gnome = current_desktop_has("GNOME");
        let kde = current_desktop_has("KDE");
        if !gnome && !run("kbuildsycoca6", &[OsStr::new("--noincremental")]) {
            run("kbuildsycoca5", &[]);
        }
        let hicolor = data_home.join("icons").join("hicolor");
        if !kde && hicolor.join("index.theme").is_file() {
            run(
                "gtk-update-icon-cache",
                &[OsStr::new("-f"), OsStr::new("-t"), hicolor.as_os_str()],
            );
        }
    });
}

fn run(program: &str, args: &[&OsStr]) -> bool {
    Command::new(program)
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .map(|status| status.success())
        .unwrap_or(false)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_data_home(label: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "kernelcode-desktop-integration-{label}-{}",
            uuid::Uuid::new_v4()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn cleanup(dir: &Path) {
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn entry_name_matches_the_inhibitor_owner() {
        assert_eq!(format!("{APP_NAME}.desktop"), ENTRY_FILES[0]);
    }

    #[test]
    fn desktop_names_are_case_insensitive_and_colon_separated() {
        assert!(desktop_has("ubuntu:GNOME", "GNOME"));
        assert!(desktop_has("KDE", "kde"));
        assert!(!desktop_has("GNOME", "KDE"));
        // A hybrid session matches both names, so neither cache is skipped.
        assert!(desktop_has("KDE:GNOME", "GNOME"));
        assert!(desktop_has("KDE:GNOME", "KDE"));
    }

    #[test]
    fn generated_entry_accepts_urls_and_files() {
        let text = entry_text("\"/opt/KernelCode.AppImage\"", true);
        assert!(text.contains("Exec=\"/opt/KernelCode.AppImage\" %U\n"));
    }

    #[test]
    fn quotes_paths_for_the_exec_key() {
        assert_eq!(
            quote_exec("/home/user/KernelCode.AppImage").as_deref(),
            Some("\"/home/user/KernelCode.AppImage\"")
        );
        assert_eq!(
            quote_exec(r"/home/user/My Apps/100%.AppImage$x").as_deref(),
            Some("\"/home/user/My Apps/100%%.AppImage\\$x\"")
        );
    }

    #[test]
    fn installs_one_visible_entry_and_a_hidden_alias_when_no_entry_exists() {
        let data_home = temp_data_home("install");
        let appimage = Path::new("/home/user/My Apps/KernelCode.AppImage");

        assert!(install_with_system_entry(&data_home, appimage, false));

        for (name, hidden) in [
            ("KernelCode.desktop", false),
            ("com.kernelcode.desktop", true),
        ] {
            let text = std::fs::read_to_string(data_home.join("applications").join(name)).unwrap();
            assert!(text.contains(MARKER), "{name}");
            assert_eq!(text.contains("NoDisplay=true"), hidden, "{name}");
            assert!(text.contains(&format!("Icon={ICON_NAME}")), "{name}");
            assert!(
                text.contains("Exec=\"/home/user/My Apps/KernelCode.AppImage\""),
                "{name}"
            );
        }
        let visible =
            std::fs::read_to_string(data_home.join("applications").join("KernelCode.desktop"))
                .unwrap();
        assert!(visible.contains("NoDisplay=false"));
        assert!(visible.contains("Categories=Development;IDE;"));
        assert!(visible.contains("GenericName=AI coding workspace"));
        assert!(!visible.contains("Categories=Development;\n"));

        for (size, bytes) in [
            ("256x256", ICON_256),
            ("128x128", ICON_128),
            ("32x32", ICON_32),
        ] {
            let icon = data_home
                .join("icons")
                .join("hicolor")
                .join(size)
                .join("apps")
                .join(format!("{ICON_NAME}.png"));
            assert_eq!(std::fs::read(icon).unwrap(), bytes, "{size}");
        }

        cleanup(&data_home);
    }

    #[test]
    fn updates_our_entry_when_the_appimage_moves() {
        let data_home = temp_data_home("move");
        assert!(install_with_system_entry(
            &data_home,
            Path::new("/old/KernelCode.AppImage"),
            false
        ));
        assert!(!install_with_system_entry(
            &data_home,
            Path::new("/old/KernelCode.AppImage"),
            false
        ));
        assert!(install_with_system_entry(
            &data_home,
            Path::new("/new/KernelCode.AppImage"),
            false
        ));

        let text =
            std::fs::read_to_string(data_home.join("applications").join("KernelCode.desktop"))
                .unwrap();
        assert!(text.contains("/new/KernelCode.AppImage"));
        assert!(!text.contains("/old/KernelCode.AppImage"));

        cleanup(&data_home);
    }

    #[test]
    fn does_not_overwrite_a_foreign_desktop_entry() {
        let data_home = temp_data_home("foreign");
        let applications = data_home.join("applications");
        std::fs::create_dir_all(&applications).unwrap();
        let foreign = "[Desktop Entry]\nName=Custom KernelCode\n";
        std::fs::write(applications.join("KernelCode.desktop"), foreign).unwrap();

        assert!(install_with_system_entry(
            &data_home,
            Path::new("/home/user/KernelCode.AppImage"),
            false
        ));

        assert_eq!(
            std::fs::read_to_string(applications.join("KernelCode.desktop")).unwrap(),
            foreign
        );
        assert!(applications.join("com.kernelcode.desktop").is_file());

        cleanup(&data_home);
    }
    #[test]
    fn packaged_entry_is_not_shadowed_by_a_hidden_user_entry() {
        let data_home = temp_data_home("packaged");
        let applications = data_home.join("applications");
        std::fs::create_dir_all(&applications).unwrap();
        std::fs::write(
            applications.join("com.kernelcode.desktop"),
            format!("[Desktop Entry]\n{MARKER}\nNoDisplay=true\n"),
        )
        .unwrap();

        assert!(install_with_system_entry(
            &data_home,
            Path::new("/home/user/KernelCode.AppImage"),
            true
        ));

        assert!(!applications.join("com.kernelcode.desktop").exists());
        assert!(applications.join("KernelCode.desktop").exists());
        cleanup(&data_home);
    }

    #[test]
    fn a_foreign_visible_com_entry_keeps_our_entry_hidden_and_intact() {
        let data_home = temp_data_home("foreign-visible");
        let applications = data_home.join("applications");
        std::fs::create_dir_all(&applications).unwrap();
        let foreign =
            "[Desktop Entry]\nName=KernelCode\nExec=/usr/bin/kernelcode\nNoDisplay = FALSE\n";
        std::fs::write(applications.join("com.kernelcode.desktop"), foreign).unwrap();

        assert!(install_with_system_entry(
            &data_home,
            Path::new("/home/user/KernelCode.AppImage"),
            false
        ));

        assert_eq!(
            std::fs::read_to_string(applications.join("com.kernelcode.desktop")).unwrap(),
            foreign
        );
        let ours = std::fs::read_to_string(applications.join("KernelCode.desktop")).unwrap();
        assert!(ours.contains(MARKER));
        assert!(ours.contains("NoDisplay=true"));
        cleanup(&data_home);
    }

    #[test]
    fn a_foreign_hidden_entry_does_not_block_the_visible_entry() {
        let data_home = temp_data_home("foreign-hidden");
        let applications = data_home.join("applications");
        std::fs::create_dir_all(&applications).unwrap();
        std::fs::write(
            applications.join("com.kernelcode.desktop"),
            "[Desktop Entry]\nNoDisplay = TRUE\n",
        )
        .unwrap();

        assert!(install_with_system_entry(
            &data_home,
            Path::new("/home/user/KernelCode.AppImage"),
            false
        ));

        let ours = std::fs::read_to_string(applications.join("KernelCode.desktop")).unwrap();
        assert!(ours.contains("NoDisplay=false"));
        assert!(
            std::fs::read_to_string(applications.join("com.kernelcode.desktop"))
                .unwrap()
                .contains("NoDisplay = TRUE")
        );
        cleanup(&data_home);
    }

    #[test]
    fn nodisplay_parsing_accepts_case_and_spaces() {
        assert!(is_hidden("[Desktop Entry]\nNoDisplay = TRUE\n"));
        assert!(is_hidden("NoDisplay=true\r\n"));
        assert!(!is_hidden("NoDisplay=false"));
        assert!(!is_hidden("#NoDisplay=true"));
        assert!(!is_hidden("Name=KernelCode"));
    }
}
