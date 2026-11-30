//! Shared resolution of the OpenCode configuration directory.
//!
//! Precedence: `OPENCODE_CONFIG_DIR`, `$XDG_CONFIG_HOME/opencode`, then the
//! `~/.config/opencode` default.

use std::path::PathBuf;

/// Pure precedence chain, so tests cover it without touching the environment.
fn resolve_config_dir(
    env_dir: Option<String>,
    xdg: Option<String>,
    home: Option<String>,
) -> PathBuf {
    if let Some(dir) = env_dir {
        return PathBuf::from(dir);
    }
    if let Some(xdg) = xdg {
        let root = PathBuf::from(xdg);
        if root.is_absolute() {
            return root.join("opencode");
        }
    }
    let home = home.or_else(crate::dirs_home);
    match home {
        Some(home) => PathBuf::from(home).join(".config/opencode"),
        // Last resort so the app still finds a relative config when HOME was
        // scrubbed from the environment.
        None => PathBuf::from(".config/opencode"),
    }
}

/// The directory holding OpenCode's user-scope configuration files.
pub(crate) fn opencode_config_dir() -> PathBuf {
    resolve_config_dir(
        std::env::var("OPENCODE_CONFIG_DIR").ok(),
        std::env::var("XDG_CONFIG_HOME").ok(),
        None,
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn explicit_dir_wins_over_everything() {
        assert_eq!(
            resolve_config_dir(
                Some("/custom/opencode".into()),
                Some("/xdg".into()),
                Some("/home/user".into()),
            ),
            PathBuf::from("/custom/opencode")
        );
    }

    #[test]
    fn xdg_is_used_without_an_explicit_dir() {
        assert_eq!(
            resolve_config_dir(None, Some("/xdg".into()), Some("/home/user".into())),
            PathBuf::from("/xdg/opencode")
        );
    }

    #[test]
    fn a_relative_xdg_value_is_ignored() {
        assert_eq!(
            resolve_config_dir(None, Some("relative/xdg".into()), Some("/home/user".into())),
            PathBuf::from("/home/user/.config/opencode")
        );
    }

    #[test]
    fn home_is_the_final_fallback() {
        assert_eq!(
            resolve_config_dir(None, None, Some("/home/user".into())),
            PathBuf::from("/home/user/.config/opencode")
        );
    }
}
